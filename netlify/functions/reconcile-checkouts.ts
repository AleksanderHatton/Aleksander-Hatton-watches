// Scheduled recovery complements Stripe webhooks. Incomplete checks keep the hold.
import Stripe from 'stripe';
import { getServiceSupabase } from './_shared';

export const config = { schedule: '*/15 * * * *' };
const maxPages = 5;
const runBudgetMs = 20_000;

// A null result means Stripe explicitly confirmed the last page with no match.
// Timeouts, missing cursors and page limits must never be treated as no match.
async function findSession(stripe: Stripe, order: { id: string; created_at: string }, deadline: number) {
  const created = Math.floor(Date.parse(order.created_at) / 1000);
  if (!Number.isSafeInteger(created)) throw new Error('Missing order date');
  let cursor: string | undefined;
  for (let page = 0; page < maxPages && Date.now() < deadline; page++) {
    const result = await stripe.checkout.sessions.list({
      created: { gte: created - 300, lte: created + 3600 }, limit: 100,
      ...(cursor ? { starting_after: cursor } : {}),
    });
    const match = result.data.find(candidate => candidate.metadata?.order_id === order.id);
    if (match) return match;
    if (result.has_more === false) return null;
    const next = result.data.at(-1)?.id;
    if (result.has_more !== true || !next || next === cursor) break;
    cursor = next;
  }
  throw new Error('Incomplete checkout history');
}

export const handler = async () => {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return { statusCode: 503 };
  const deadline = Date.now() + runBudgetMs;
  const stripe = new Stripe(key, { timeout: 4000, maxNetworkRetries: 0 });
  const live = /^(?:sk|rk)_live_/.test(key);
  const db = getServiceSupabase();
  const cutoff = new Date(Date.now() - 65 * 60_000).toISOString();
  const { data: orders, error } = await db.from('orders')
    .select('id,watch_id,created_at,stripe_session_id').eq('payment_status', 'Pending')
    .lt('created_at', cutoff).order('created_at').limit(50);
  if (error) throw new Error('Could not read pending checkouts');

  for (const order of orders || []) {
    if (Date.now() >= deadline) break;
    try {
      const session = order.stripe_session_id
        ? await stripe.checkout.sessions.retrieve(order.stripe_session_id)
        : await findSession(stripe, order, deadline);

      if (session || order.stripe_session_id) {
        if (!session?.id || session.metadata?.order_id !== order.id || session.metadata?.watch_id !== order.watch_id ||
            session.mode !== 'payment' || session.livemode !== live ||
            (order.stripe_session_id && order.stripe_session_id !== session.id))
          throw new Error('Session mismatch');
        if (!order.stripe_session_id) {
          const update = await db.from('orders').update({ stripe_session_id: session.id })
            .eq('id', order.id).eq('payment_status', 'Pending').is('stripe_session_id', null).select('id').maybeSingle();
          if (update.error) throw update.error;
          if (!update.data) continue; // A concurrent webhook or reconciliation already handled it.
        }
      }

      if (session === null || (session.status === 'expired' && session.payment_status === 'unpaid')) {
        const result = await db.rpc('release_watch_checkout', { p_order: order.id, p_session: session?.id || null });
        if (result.error) throw result.error;
      } else if (session.status === 'complete' && session.payment_status === 'paid') {
        if (session.currency !== 'gbp' || !Number.isSafeInteger(session.amount_total) || session.amount_total <= 0)
          throw new Error('Invalid payment details');
        const result = await db.rpc('complete_watch_checkout', {
          p_order: order.id, p_watch: order.watch_id, p_session: session.id,
          p_amount: session.amount_total, p_currency: session.currency,
        });
        if (result.error) throw result.error;
        if (!result.data?.duplicate) {
          const n = await db.from('notifications').insert({
            title: 'Recovered payment: contact customer',
            message: `Order ${order.id} was recovered from Stripe. Check its shipping details and send confirmation to the customer.`,
            type: 'payment',
          });
          if (n.error) console.error('Could not record recovered payment notification');
        }
      }
      // Complete/unpaid sessions may represent delayed payment methods: retain hold.
    } catch { console.error('Checkout reconciliation needs review'); }
  }
  return { statusCode: 200 };
};
