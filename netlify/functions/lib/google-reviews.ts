import type Stripe from 'stripe';
import { ukDelivery } from '../../../src/shared/content';
import { isValidEmail } from '../_shared';
import { lifetime } from './checkout-return';

// Dispatch from England. Update annually and for one-off closures.
// https://www.gov.uk/bank-holidays (England and Wales, checked 24 December 2026).
const holidays = new Set([
  '2026-01-01', '2026-04-03', '2026-04-06', '2026-05-04', '2026-05-25', '2026-08-31', '2026-12-25', '2026-12-28',
  '2027-01-01', '2027-03-26', '2027-03-29', '2027-05-03', '2027-05-31', '2027-08-30', '2027-12-27', '2027-12-28',
  '2028-01-03', '2028-04-14', '2028-04-17', '2028-05-01', '2028-05-29', '2028-08-28', '2028-12-25', '2028-12-26',
  '2029-01-01', '2029-03-30', '2029-04-02', '2029-05-07', '2029-05-28', '2029-08-27', '2029-12-25', '2029-12-26',
]);

export function estimatedDelivery(paid: Date) {
  const local = paid.toLocaleDateString('sv-SE', { timeZone: 'Europe/London' });
  const date = new Date(local + 'T00:00:00Z');
  let remaining = ukDelivery.dispatch.max + ukDelivery.transit.max;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const day = date.getUTCDay();
    if (day !== 0 && day !== 6 && !holidays.has(date.toISOString().slice(0, 10))) remaining--;
  }
  return date.toISOString().slice(0, 10);
}

export interface ReviewOrder {
  id: string;
  watch_id: string;
  client_email: string;
  stripe_session_id: string;
  amount: number;
  payment_status: string;
  payment_method: string;
  google_review_offered_at: string | null;
}

export function verifiedSurvey(order: ReviewOrder, session: Stripe.Checkout.Session, now: number) {
  const intent = session.payment_intent;
  const pence = order.amount * 100;
  if (
    order.payment_status !== 'Paid' || order.payment_method !== 'Stripe Checkout' ||
    order.google_review_offered_at !== null || !order.id || !order.watch_id ||
    !Number.isSafeInteger(order.amount) || pence <= 0 ||
    session.id !== order.stripe_session_id || session.metadata?.order_id !== order.id ||
    session.metadata?.watch_id !== order.watch_id || session.mode !== 'payment' ||
    !session.livemode || session.status !== 'complete' || session.payment_status !== 'paid' ||
    session.currency !== 'gbp' || session.amount_total !== pence ||
    !Number.isSafeInteger(session.created) || session.created * 1000 > now ||
    now - session.created * 1000 > lifetime * 1000 ||
    !intent || typeof intent === 'string' || !intent.livemode || intent.status !== 'succeeded' ||
    intent.currency !== 'gbp' || intent.amount_received !== pence
  ) return null;

  // A previously paid Checkout Session can still say "paid" after a refund.
  const charge = intent.latest_charge;
  if (
    !charge || typeof charge === 'string' || !charge.livemode || charge.status !== 'succeeded' ||
    !charge.paid || !charge.captured || charge.currency !== 'gbp' || charge.amount_captured !== pence ||
    charge.refunded !== false || charge.amount_refunded !== 0 || charge.disputed !== false ||
    !Number.isSafeInteger(charge.created) || charge.created < session.created || charge.created * 1000 > now
  ) return null;

  const legacy = session as { shipping_details?: { address?: { country?: string } } };
  const shipping = session.collected_information?.shipping_details ?? legacy.shipping_details;
  const country = shipping?.address?.country;
  const email = order.client_email;
  if (
    country !== ukDelivery.country || !isValidEmail(email) ||
    (session.customer_details?.email ?? session.customer_email)?.toLowerCase() !== email ||
    (session.customer_email && session.customer_email.toLowerCase() !== email)
  ) return null;

  return {
    merchant_id: Number(process.env.GOOGLE_CUSTOMER_REVIEWS_MERCHANT_ID),
    order_id: order.id,
    email,
    delivery_country: country,
    estimated_delivery_date: estimatedDelivery(new Date(charge.created * 1000)),
  };
}
