import { isIP } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { publicKeys, type ConditionDetails } from '../../src/shared/condition';
import { MAX_STOCK_IMAGES } from '../../src/shared/watch-options';
import { CONTACT_EMAIL } from '../../src/lib/contact';

// Same-origin clients need no CORS grant. Never fall back to a wildcard.
function allowedOrigin() {
  try {
    const site = new URL(process.env.SITE_URL || process.env.URL || '');
    if (site.protocol === 'https:' && !site.username && !site.password) return site.origin;
  } catch { /* Missing site configuration leaves cross-origin reads disabled. */ }
  return undefined;
}

export function json(statusCode: number, body: unknown) {
  const origin = allowedOrigin();
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      ...(origin ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      } : {}),
      Vary: 'Origin',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      'Referrer-Policy': 'no-referrer',
    },
    body: JSON.stringify(body),
  };
}

// Escape user-supplied text before it goes into notification emails so nobody can
// inject markup or links into your inbox.
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isValidEmail(value: unknown): boolean {
  const email = String(value ?? '').trim();
  return email.length > 3 && email.length < 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Trim and cap free-text fields so nobody can post megabyte-sized payloads.
export function clampText(value: unknown, max = 2000): string {
  return String(value ?? '').trim().slice(0, max);
}

// Simple spam trap. The form renders a hidden field that real users never see.
// If it comes back filled, it was a bot. Returns true when the request looks like spam.
export function isHoneypotTripped(body: any): boolean {
  const trap = body?.company || body?.website || body?.hp;
  return typeof trap === 'string' && trap.trim().length > 0;
}

export function getServiceSupabase() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing SUPABASE_URL/VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function getRequester(event: any, supabase = getServiceSupabase()) {
  const auth = event.headers?.authorization || event.headers?.Authorization || '';
  if (!auth) return { user: null, profile: null, isAdmin: false };
  // A failed account check must not silently submit a signed-in request as a guest.
  const token = typeof auth === 'string' && /^Bearer \S+$/i.test(auth) ? auth.slice(7) : '';
  if (!token) throw new HttpError(401, 'Please sign in again.');

  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData?.user) {
    if (userError?.status === 429 || (userError?.status ?? 0) >= 500) {
      throw new HttpError(503, 'Account verification is temporarily unavailable.');
    }
    throw new HttpError(401, 'Please sign in again.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, name, email, phone, role')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profileError) throw new HttpError(503, 'Account details are temporarily unavailable.');
  const role = profile?.role || 'customer';
  const isAdmin = role === 'admin' || role === 'dealer';
  // This API uses a server role, so enforce the same opt-in rule as the
  // database. Only trust factors returned by Auth for this exact bearer token.
  if (isAdmin && userData.user.factors?.some(f => f.factor_type === 'totp' && f.status === 'verified')) {
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(token);
    if (error) throw new HttpError(503, 'Account verification is temporarily unavailable.');
    if (data?.currentLevel !== 'aal2') throw new HttpError(403, 'Open your account and enter your authenticator code.');
  }
  return {
    user: userData.user,
    profile,
    isAdmin,
  };
}

// Error type that carries a status code so route handlers can throw
// user-facing errors without leaking internal details on a generic 500.
export class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function requireBody(event: any) {
  if (!event.body) return {};
  const type = event.headers?.['content-type'] ?? event.headers?.['Content-Type'];
  if (type !== undefined && String(type).split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new HttpError(415, 'Expected an application/json request.');
  }
  // Cap request bodies at 100KB. Legitimate form submissions are tiny.
  if (typeof event.body !== 'string' || event.isBase64Encoded) {
    throw new HttpError(400, 'Expected a JSON request.');
  }
  if (Buffer.byteLength(event.body, 'utf8') > 100_000) {
    throw new HttpError(413, 'Request body too large.');
  }
  try {
    const parsed = JSON.parse(event.body, (key, value) => {
      // No application form needs object metadata, even in nested settings.
      if (['__proto__', 'constructor', 'prototype'].includes(key.trim())) throw new Error('Invalid field');
      return value;
    });
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed;
  } catch {
    throw new HttpError(400, 'Request body must be a JSON object.');
  }
}

// Provider errors can contain contact details, tokens or signed URLs. Keep
// the diagnostic event, without passing its payload to logs or the browser.
export function errorResponse(err: any) {
  if (err instanceof HttpError) return json(err.statusCode, { error: err.message });
  console.error('Application request failed.');
  return json(500, { error: 'Server error. Please try again shortly.' });
}

// PostgREST .or() filters are comma-delimited, so a value containing commas or
// parentheses could inject extra filter clauses. Wrapping the value in double
// quotes (and stripping quote/backslash characters) makes it a literal.
export function orFilterValue(value: string) {
  return `"${String(value).replace(/["\\]/g, '')}"`;
}

// Best-effort in-memory rate limiter. State only survives while the function
// instance is warm, so this is a speed bump against casual abuse and email
// bombing via the Resend notifications, not a hard guarantee. A durable
// limiter would need Redis/Upstash or Cloudflare in front.
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(event: any, key: string, limit = 8, windowMs = 60_000): void {
  // Use only the connecting address supplied by Netlify. Do not trust
  // client-supplied forwarding chains when the platform value is absent.
  const address = event.headers?.['x-nf-client-connection-ip'];
  const ip = typeof address === 'string' && isIP(address) ? address : 'unknown';
  const bucketKey = `${key}:${ip}`;
  const now = Date.now();
  const bucket = rateBuckets.get(bucketKey);

  if (!bucket || now >= bucket.resetAt) {
    // Bound the map even when every request is from a different address.
    // Replace one old window instead of resetting everyone else's counters.
    if (bucket) rateBuckets.delete(bucketKey);
    if (rateBuckets.size >= 5000) rateBuckets.delete(rateBuckets.keys().next().value);
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    throw new HttpError(429, 'Too many requests. Please wait a minute and try again.');
  }
}

export async function sendEmail(params: { subject: string; html: string; to?: string; replyTo?: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || 'Aleksander Hatton <onboarding@resend.dev>';
  const to = params.to || process.env.ADMIN_EMAIL || CONTACT_EMAIL;

  if (!apiKey || !to) {
    console.warn('Email skipped. Missing RESEND_API_KEY.');
    return;
  }

  const resend = new Resend(apiKey);
  try {
  const result = await resend.emails.send({
    from,
    to,
    subject: params.subject,
    html: params.html,
    replyTo: params.replyTo,
  });
  if (result.error) console.error('Email notification declined.');
  } catch { console.error('Email notification failed.'); }
}

export function toWatch(row: any) {
  const details = row.watch_condition_reports?.details || {};
  const number = row.watch_stock_numbers;
  const report: ConditionDetails = {};
  for (const key of publicKeys) if (typeof details[key] === 'string') report[key] = details[key];
  return {
    report, hasVideo: Boolean(row.watch_condition_reports?.video_path),
    stockNumber: (Array.isArray(number) ? number[0] : number)?.stock_number as string | undefined,
    id: row.id,
    brand: row.brand || '',
    model: row.model || '',
    reference: row.reference || '',
    year: row.year || '',
    condition: row.condition || '',
    box: row.box || 'Unsure',
    papers: row.papers || 'Unsure',
    price: Number(row.price || 0),
    image: row.image || '',
    images: Array.isArray(row.images) ? row.images : (row.image ? [row.image] : []),
    status: row.status || 'Available',
    description: row.description || '',
    createdAt: row.created_at || row.createdAt || '',
    updatedAt: row.updated_at || row.created_at || '',
    soldAt: row.sold_at || '',
    movement: row.movement || details.movement || '', caseSize: row.case_size || details.caseSize || '',
    dialColour: row.dial_colour || details.dialColour || '', material: row.material || details.material || '',
    serviceNotes: row.service_notes || '', warrantyNotes: row.warranty_notes || '',
    mpn: row.mpn || '', gtin: row.gtin || '',
  };
}

export function fromWatch(body: any) {
  if (!clampText(body.brand,120) || !clampText(body.model,200)) throw new HttpError(400,'Brand and model are required.');
  if (!Number.isSafeInteger(Number(body.price)) || Number(body.price)<=0) throw new HttpError(400,'Enter a positive whole-pound price.');
  if (body.status && !['Available','Reserved','Sold'].includes(body.status)) throw new HttpError(400,'Invalid stock status.');
  if (body.gtin && !/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(body.gtin)) throw new HttpError(400,'Use a verified GTIN of 8, 12, 13 or 14 digits, or leave blank.');
  const images = Array.isArray(body.images)
    ? body.images.filter((image: any) => typeof image === 'string' && image.trim().length > 0)
    : [];
  const primaryImage = images[0] || body.image || '';
  if (images.length > MAX_STOCK_IMAGES) throw new HttpError(400, `A watch can have up to ${MAX_STOCK_IMAGES} photographs.`);

  return {
    brand: body.brand,
    model: body.model,
    reference: body.reference || '',
    year: body.year || '',
    condition: body.condition || '',
    box: body.box || 'Unsure',
    papers: body.papers || 'Unsure',
    price: Number(body.price || 0),
    image: primaryImage,
    images: images.length > 0 ? images : (primaryImage ? [primaryImage] : []),
    status: body.status || 'Available',
    description: body.description || '',
    movement: clampText(body.movement,120), case_size: clampText(body.caseSize,100),
    dial_colour: clampText(body.dialColour,100), material: clampText(body.material,200),
    service_notes: clampText(body.serviceNotes,4000), warranty_notes: clampText(body.warrantyNotes,4000),
    mpn: clampText(body.mpn,70), gtin: clampText(body.gtin,14),
  };
}

export function toValuation(row: any) {
  return {
    id: row.id,
    name: row.name || '',
    email: row.email || '',
    phone: row.phone || '',
    preferredContact: row.preferred_contact || 'Email',
    location: row.location || '',
    brand: row.brand || '',
    model: row.model || '',
    reference: row.reference || '',
    year: row.year || '',
    condition: row.condition || '',
    box: row.box || 'Unsure',
    papers: row.papers || 'Unsure',
    receipt: row.receipt || 'Unsure',
    serviceHistory: row.service_history || '',
    askingPrice: row.asking_price || '',
    additionalDetails: row.additional_details || '',
    photos: row.photos || {},
    status: row.status || 'Pending Review',
    adminNotes: row.admin_notes || '',
    createdAt: row.created_at || '',
  };
}

// Link guest history only to an exact, confirmed email. A record already
// bound to another account never transfers on a matching contact address.
export function historyFilter(user: { id: string; email?: string; email_confirmed_at?: string }, column: 'email' | 'client_email') {
  const owner = 'user_id.eq.' + user.id;
  const email = user.email?.trim().toLowerCase();
  if (!user.email_confirmed_at || !email || !isValidEmail(email) || /["\\]/.test(email)) return owner;
  return owner + ',and(user_id.is.null,' + column + '.eq.' + orFilterValue(email) + ')';
}

export function customerValuation(row: any) {
  const { id, email, brand, model, reference, askingPrice, status, createdAt } = toValuation(row);
  return { id, email, brand, model, reference, askingPrice, status, createdAt };
}

export function customerOrder(row: any) {
  const { id, watchDetails, clientEmail, paymentStatus, paymentMethod, createdAt } = toOrder(row);
  const { brand, model, reference, price } = watchDetails;
  return { id, watchDetails: { brand, model, reference, price }, clientEmail, paymentStatus, paymentMethod, createdAt };
}

function valuationPhotos(photos: unknown) {
  if (photos == null) return {};
  if (typeof photos !== 'object' || Array.isArray(photos)) throw new HttpError(400, 'Invalid photographs.');
  const keys = ['front', 'back', 'side', 'boxPapers', 'additional'];
  const path = /^submissions\/\d{4}-(?:0[1-9]|1[0-2])\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.jpg$/i;
  for (const [key, value] of Object.entries(photos)) {
    if (!keys.includes(key) || typeof value !== 'string' || (value && !path.test(value)))
      throw new HttpError(400, 'Please upload each valuation photograph using the form.');
  }
  return photos;
}

export function fromValuation(body: any, userId?: string | null) {
  return {
    user_id: userId || null,
    name: body.name || '',
    email: (body.email || '').toLowerCase().trim(),
    phone: body.phone || '',
    preferred_contact: body.preferredContact || 'Email',
    location: body.location || '',
    brand: body.brand || '',
    model: body.model || '',
    reference: body.reference || '',
    year: body.year || '',
    condition: body.condition || '',
    box: body.box || 'Unsure',
    papers: body.papers || 'Unsure',
    receipt: body.receipt || 'Unsure',
    service_history: body.serviceHistory || '',
    asking_price: body.askingPrice || '',
    additional_details: body.additionalDetails || '',
    photos: valuationPhotos(body.photos),
    status: 'Pending Review',
    admin_notes: '',
  };
}

export function toOrder(row: any) {
  return {
    id: row.id,
    watchId: row.watch_id || '',
    watchDetails: row.watch_details || {},
    clientName: row.client_name || '',
    clientEmail: row.client_email || '',
    clientPhone: row.client_phone || '',
    clientAddress: row.client_address || '',
    clientCity: row.client_city || '',
    clientPostcode: row.client_postcode || '',
    paymentStatus: row.payment_status || 'Pending',
    paymentMethod: row.payment_method || '',
    createdAt: row.created_at || '',
  };
}

export function fromOrder(body: any, userId?: string | null) {
  return {
    user_id: userId || null,
    watch_id: body.watchId || body.watch_id,
    watch_details: body.watchDetails || body.watch_details || {},
    client_name: body.clientName || '',
    client_email: (body.clientEmail || '').toLowerCase().trim(),
    client_phone: body.clientPhone || '',
    client_address: body.clientAddress || '',
    client_city: body.clientCity || '',
    client_postcode: body.clientPostcode || '',
    payment_status: body.paymentStatus || 'Pending',
    payment_method: body.paymentMethod || 'Stripe Checkout',
    amount: Number(body.amount || 0),
  };
}
