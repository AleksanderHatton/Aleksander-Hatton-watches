import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { DEFAULT_ORIGIN } from '../../../src/shared/catalogue';

export const checkoutReturn = '/account?payment=success';
export const lifetime = 3600; // Stripe holds the watch for 30 minutes.
export const liveSession = /^cs_live_[a-zA-Z0-9]{16,200}$/;

export function reviewsEnabled(env: NodeJS.ProcessEnv = process.env) {
  const id = env.GOOGLE_CUSTOMER_REVIEWS_MERCHANT_ID || '';
  // CONTEXT is a build variable and may be absent in Netlify Functions. Restrict
  // the flag and credentials to the production context and verify the runtime URL.
  return (!env.CONTEXT || env.CONTEXT === 'production') && env.GOOGLE_CUSTOMER_REVIEWS_ENABLED === 'true'
    && (env.URL || '').replace(/\/+$/, '') === DEFAULT_ORIGIN
    && (env.SITE_URL || DEFAULT_ORIGIN).replace(/\/+$/, '') === DEFAULT_ORIGIN
    && /^(?:rk|sk)_live_/.test(env.STRIPE_SECRET_KEY || '')
    && /^[1-9]\d{0,14}$/.test(id)
    && /^[a-f0-9]{64}$/i.test(env.GOOGLE_CUSTOMER_REVIEWS_RETURN_KEY || '');
}

// A shared URL, an order reference or an account login alone must never reveal a guest's email.
// Use a separate cookie per checkout so simultaneous purchases in different tabs still work.
function name(id: string) {
  return '__Host-ahw-return-' + createHash('sha256').update(id).digest('hex').slice(0, 24);
}
function signature(id: string) {
  return createHmac('sha256', Buffer.from(process.env.GOOGLE_CUSTOMER_REVIEWS_RETURN_KEY!, 'hex'))
    .update('order-confirmation:' + id).digest();
}
export function returnCookie(id: string, clear = false) {
  const value = clear ? '' : signature(id).toString('hex');
  return `${name(id)}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${clear ? 0 : lifetime}`;
}
export function validReturn(id: string, cookies: string) {
  if (!liveSession.test(id)) return false;
  const prefix = name(id) + '=';
  const value = cookies.split(';').map(s => s.trim()).find(s => s.startsWith(prefix))?.slice(prefix.length);
  return !!value && /^[a-f0-9]{64}$/.test(value) && timingSafeEqual(signature(id), Buffer.from(value, 'hex'));
}
