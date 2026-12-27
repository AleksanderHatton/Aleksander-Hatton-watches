import type { Context } from '@netlify/functions';
import Stripe from 'stripe';
import { DEFAULT_ORIGIN } from '../../src/shared/catalogue';
import { checkRateLimit, getServiceSupabase } from './_shared';
import { returnCookie, reviewsEnabled, validReturn } from './lib/checkout-return';
import { verifiedSurvey, type ReviewOrder } from './lib/google-reviews';

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
};
const empty = (status = 204) => new Response(null, { status, headers });

const production = {
  database: getServiceSupabase,
  retrieve: (id: string): Promise<Stripe.Checkout.Session> =>
    new Stripe(process.env.STRIPE_SECRET_KEY!, { maxNetworkRetries: 0, timeout: 4000 })
      .checkout.sessions.retrieve(id, { expand: ['payment_intent.latest_charge'] }),
};

// A POST consumes the invitation. Returning to the site never fulfils an order.
export async function confirm(request: Request, services = production, clientIp = '') {
  if (request.method !== 'POST') return empty(405);
  if (!reviewsEnabled() || new URL(request.url).origin !== DEFAULT_ORIGIN ||
      request.headers.get('origin') !== DEFAULT_ORIGIN ||
      request.headers.get('content-type')?.split(';')[0] !== 'application/json') return empty(403);

  const body = await request.text();
  if (body.length > 300) return empty(400);
  let id: string;
  try {
    const data = JSON.parse(body);
    if (typeof data?.session_id !== 'string' || Object.keys(data).length !== 1) return empty(400);
    id = data.session_id;
  } catch { return empty(400); }
  if (!validReturn(id, request.headers.get('cookie') || '')) return empty();
  try {
    checkRateLimit({ headers: { 'x-nf-client-connection-ip': clientIp } }, 'order-confirmation', 30);
  } catch { return empty(429); }

  try {
    const db = services.database();
    const result = await db.from('orders')
      .select('id,watch_id,stripe_session_id,client_email,payment_status,payment_method,amount,google_review_offered_at')
      .eq('stripe_session_id', id).maybeSingle();
    if (result.error) throw result.error;
    const order: ReviewOrder = result.data;
    if (!order || order.stripe_session_id !== id || order.payment_method !== 'Stripe Checkout' ||
        order.google_review_offered_at !== null) return empty();
    if (order.payment_status === 'Pending') return empty(202); // The signed webhook may still be running.
    if (order.payment_status !== 'Paid') return empty();

    const session = await services.retrieve(id);
    const offer = verifiedSurvey(order, session, Date.now());
    if (!offer) return empty();

    // Compare and set. A concurrent tab, refresh or replay gets no customer data.
    const claim = await db.from('orders')
      .update({ google_review_offered_at: new Date().toISOString() })
      .eq('id', order.id).eq('stripe_session_id', id).eq('payment_status', 'Paid')
      .eq('watch_id', order.watch_id).eq('amount', order.amount).eq('payment_method', 'Stripe Checkout')
      .is('google_review_offered_at', null).select('id,client_email').maybeSingle();
    if (claim.error) throw claim.error;
    if (claim.data?.id !== order.id || claim.data.client_email !== offer.email) return empty();
    return Response.json(offer, { headers: { ...headers, 'Set-Cookie': returnCookie(id, true) } });
  } catch {
    // Do not log request bodies, emails, session IDs or provider exceptions.
    console.warn('Order confirmation check unavailable');
    return empty(503);
  }
}

export default (request: Request, context: Context) =>
  context.deploy.context === 'production' && context.deploy.published ? confirm(request, production, context.ip) : empty(403);
