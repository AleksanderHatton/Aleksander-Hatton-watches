import Stripe from 'stripe';
import { escapeHtml, getServiceSupabase, json, sendEmail } from './_shared';

const handled = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'checkout.session.expired',
];

export const handler = async (event: any) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed.' });
  const key = process.env.STRIPE_SECRET_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!key || !secret) return json(503, { error: 'Payment processing unavailable.' });

  const stripe = new Stripe(key);
  let notification: Stripe.Event;
  try {
    notification = stripe.webhooks.constructEvent(
      event.isBase64Encoded ? Buffer.from(event.body, 'base64') : event.body,
      event.headers?.['stripe-signature'] || event.headers?.['Stripe-Signature'],
      secret,
    );
  } catch { return json(400, { error: 'Invalid webhook signature.' }); }

  const received = () => json(200, { received: true });
  if (!handled.includes(notification.type)) return received();
  try {
    const session = notification.data.object as Stripe.Checkout.Session;
    const orderId = session.metadata?.order_id;
    const watchId = session.metadata?.watch_id;
    // Ignore other integrations on the same Stripe account.
    if (!orderId || !watchId || session.mode !== 'payment') return received();
    const live = /^(?:sk|rk)_live_/.test(key);
    if (notification.livemode !== live || session.livemode !== live || !session.id)
      throw new Error('Unexpected payment environment');

    if (notification.type === 'checkout.session.expired' || notification.type === 'checkout.session.async_payment_failed') {
      const expected = notification.type === 'checkout.session.expired' ? 'expired' : 'complete';
      if (session.status !== expected || session.payment_status !== 'unpaid')
        throw new Error('Unconfirmed payment failure');
      const { error } = await getServiceSupabase().rpc('release_watch_checkout', {
        p_order: orderId, p_session: session.id,
      });
      if (error) throw error;
      return received();
    }
    // A delayed payment can complete Checkout while it is still unpaid.
    if (session.payment_status !== 'paid') return received();
    if (session.status !== 'complete' || session.currency !== 'gbp' ||
        !Number.isSafeInteger(session.amount_total) || session.amount_total <= 0)
      throw new Error('Invalid payment details');

    const db = getServiceSupabase();
    // The RPC checks the exact amount and reservation under lock.
    const { data, error } = await db.rpc('complete_watch_checkout', {
      p_order: orderId, p_watch: watchId, p_session: session.id,
      p_amount: session.amount_total, p_currency: session.currency,
    });
    if (error) throw error;
    if (data.duplicate) return received();

    const { order, watch } = data;
    // Payment state and stock are committed atomically before best-effort email.
    const shipping = session.collected_information?.shipping_details || (session as any).shipping_details;
    if (shipping?.address) {
      const a = shipping.address;
      const update = await db.from('orders').update({
        client_name: shipping.name || order.client_name,
        client_address: [a.line1, a.line2].filter(Boolean).join(', '),
        client_city: a.city || '', client_postcode: a.postal_code || '',
      }).eq('id', orderId);
      if (update.error) console.error('Checkout shipping update failed');
    }
    await sendEmail({
      subject: `Payment confirmed: ${watch.brand} ${watch.model}`,
      html: `<h2>Payment confirmed</h2><p>Order ${escapeHtml(order.id)}: ${escapeHtml(order.client_name)} paid £${Number(order.amount).toFixed(2)} for ${escapeHtml(watch.brand)} ${escapeHtml(watch.model)}.</p>`,
    });
    if (order.client_email) await sendEmail({
      to: order.client_email,
      subject: 'Payment received – Aleksander Hatton',
      html: `<h2>Thank you for your order</h2><p>We have received payment for ${escapeHtml(watch.brand)} ${escapeHtml(watch.model)}. Your order reference is ${escapeHtml(order.id)}. We will be in touch about delivery.</p>`,
    });
    return received();
  } catch {
    console.error('Payment requires retry or manual review');
    return json(500, { error: 'Payment update could not be completed. Retry required.' });
  }
};
