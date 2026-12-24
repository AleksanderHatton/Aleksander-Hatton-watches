import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import Stripe from 'stripe';
import { handler as checkout } from '../netlify/functions/create-checkout-session';
import { handler as page, confirmationHeaders } from '../netlify/functions/page';
import endpoint, { confirm } from '../netlify/functions/order-confirmation.mts';
import { estimatedDelivery, verifiedSurvey, type ReviewOrder } from '../netlify/functions/lib/google-reviews';
import { reviewsEnabled, returnCookie, validReturn } from '../netlify/functions/lib/checkout-return';
import { DEFAULT_ORIGIN } from '../src/shared/catalogue';

// No credentials, real orders, network access or Google submissions.
const id = 'cs_live_syntheticcheckout123456789';
const watch = '11111111-1111-4111-8111-111111111111';
const order: ReviewOrder = {
  id: '22222222-2222-4222-8222-222222222222', watch_id: watch, client_email: 'fixture@example.invalid',
  stripe_session_id: id, amount: 215, payment_method: 'Stripe Checkout',
  payment_status: 'Paid', google_review_offered_at: null,
};
const config = {
  CONTEXT: 'production', URL: DEFAULT_ORIGIN, SITE_URL: DEFAULT_ORIGIN, STRIPE_SECRET_KEY: ['rk', 'live', 'fixture'].join('_'),
  GOOGLE_CUSTOMER_REVIEWS_ENABLED: 'true', GOOGLE_CUSTOMER_REVIEWS_MERCHANT_ID: '42',
  GOOGLE_CUSTOMER_REVIEWS_RETURN_KEY: randomBytes(32).toString('hex'),
  SUPABASE_URL: 'https://store.example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture',
};
Object.assign(process.env, config);

const created = Math.floor(Date.now() / 1000) - 10;
function paid() {
  return {
    id, livemode: true, mode: 'payment', created, status: 'complete', payment_status: 'paid',
    metadata: { order_id: order.id, watch_id: watch }, currency: 'gbp', amount_total: 21500,
    customer_email: order.client_email, customer_details: { email: order.client_email },
    collected_information: { shipping_details: { address: { country: 'GB' } } },
    payment_intent: {
      livemode: true, status: 'succeeded', amount_received: 21500, currency: 'gbp',
      latest_charge: {
        created, livemode: true, status: 'succeeded', paid: true, captured: true, currency: 'gbp',
        amount_captured: 21500, disputed: false, refunded: false, amount_refunded: 0,
      },
    },
  } as unknown as Stripe.Checkout.Session;
}

const proof = returnCookie(id).split(';')[0];
function request(cookie = proof, body = { session_id: id } as unknown, origin = DEFAULT_ORIGIN) {
  return new Request(DEFAULT_ORIGIN + '/.netlify/functions/order-confirmation', {
    method: 'POST', headers: { origin, cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('disabled by default, production-only and never enabled with test credentials', () => {
  assert(!reviewsEnabled({}));
  assert(reviewsEnabled(config));
  assert(reviewsEnabled({ ...config, CONTEXT: undefined }));
  for (const override of [
    { CONTEXT: 'deploy-preview' }, { URL: 'https://preview.example' }, { SITE_URL: 'https://other.example' },
    { GOOGLE_CUSTOMER_REVIEWS_ENABLED: 'false' }, { GOOGLE_CUSTOMER_REVIEWS_MERCHANT_ID: '0' },
    { GOOGLE_CUSTOMER_REVIEWS_MERCHANT_ID: '42xyz' }, { STRIPE_SECRET_KEY: 'test' },
    { GOOGLE_CUSTOMER_REVIEWS_RETURN_KEY: 'not-32-bytes' },
  ]) assert(!reviewsEnabled({ ...config, ...override }));
});

test('a signed guest receipt is specific to one checkout and expires in the browser', () => {
  assert.match(returnCookie(id), /^__Host-ahw-return-\w+=[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=3600$/);
  assert(validReturn(id, 'another=1; ' + proof));
  assert(!validReturn(id + '2', proof));
  assert(!validReturn(id, proof.slice(0, -1)));
  assert(!validReturn('cs_test_invalid', proof));
  assert(!returnCookie(id).includes(id));
  assert(!returnCookie(id).includes(order.client_email));
});

test('checkout issues the Stripe placeholder and signed cookie only for the disclosed flow', async t => {
  const calls: any[] = [];
  const sessions = Object.getPrototypeOf(new Stripe('fixture').checkout.sessions);
  t.mock.method(sessions, 'create', async (params: any) => {
    calls.push(params);
    return { id, url: 'https://checkout.example.invalid', livemode: true };
  });
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(url.origin, config.SUPABASE_URL);
    if (url.pathname.endsWith('/rpc/reserve_watch_checkout')) {
      return Response.json({ order, watch: { id: watch, brand: 'Fixture', model: 'Example' } });
    }
    if (url.pathname.endsWith('/ebay_listings')) return Response.json([]);
    assert.equal(url.pathname, '/rest/v1/orders');
    assert.deepEqual(JSON.parse(String(init.body)), { stripe_session_id: id });
    return new Response(null, { status: 204 });
  });
  for (const notice of [true, false]) {
    const res = await checkout({ httpMethod: 'POST', headers: { origin: DEFAULT_ORIGIN },
      body: JSON.stringify({ watchId: watch, clientName: 'Fixture', clientEmail: order.client_email,
        clientPhone: '000', clientAddress: 'Example', clientCity: 'Example', clientPostcode: 'EXAMPLE',
        reviewNotice: notice ? 'gcr-v1' : undefined }),
    });
    assert.equal(res.statusCode, 200);
    const params = calls.at(-1);
    assert.equal(params.success_url, DEFAULT_ORIGIN + '/account?payment=success' +
      (notice ? '&session_id={CHECKOUT_SESSION_ID}' : ''));
    assert.equal(params.cancel_url, DEFAULT_ORIGIN + '/watch/' + watch + '?payment=cancelled');
    assert.deepEqual(params.metadata, { order_id: order.id, watch_id: watch });
    assert.deepEqual(params.shipping_address_collection.allowed_countries, ['GB']);
    assert.equal(res.headers['Set-Cookie'], notice ? returnCookie(id) : undefined);
  }
});

test('copied, malformed and ambiguous returns are stripped before loading the account', async () => {
  for (const query of ['payment=success&session_id=' + id, 'payment=success&session_id=bad',
    'payment=cancelled&session_id=' + id, 'payment=success&session_id=' + id + '&session_id=' + id]) {
    const response = await page({ path: '/account', httpMethod: 'GET', rawQuery: query, headers: {} });
    assert.equal(response.statusCode, 303);
    assert.doesNotMatch(JSON.stringify(response), /cs_live|example.invalid|platform\.js/);
  }
  const headers = confirmationHeaders();
  assert.match(headers['Content-Security-Policy'], /script-src 'self' https:\/\/apis.google.com;/);
  assert(!headers['Content-Security-Policy'].includes('unsafe-eval'));
  assert.equal(headers['Cache-Control'], 'private, no-store');
  assert.equal(headers['Referrer-Policy'], 'no-referrer');
  const html = await readFile('order-confirmation.html', 'utf8');
  assert(html.startsWith('<!doctype html>'));
  assert.doesNotMatch(html, /platform\.js|src\/main\.tsx|@|session_id/);
});

test('dates use London civil time and five working days including holiday and year boundaries', () => {
  for (const [date, expected] of [
    ['2026-12-24T11:00Z', '2027-01-05'], ['2026-12-26T00:00Z', '2027-01-05'],
    ['2027-03-25T10:00Z', '2027-04-05'], ['2027-07-04T23:30Z', '2027-07-12'],
    ['2027-07-02T12:00Z', '2027-07-09'], ['2028-12-22T18:00Z', '2029-01-03'],
  ]) assert.equal(estimatedDelivery(new Date(date)), expected);
});

test('rejects unpaid, mismatched, expired, test, refunded, disputed and unsupported orders', () => {
  const now = Date.now();
  for (const change of [
    { livemode: false }, { mode: 'subscription' }, { payment_status: 'unpaid' }, { status: 'open' },
    { status: 'expired' }, { created: 1 }, { id: id + 'x' }, { amount_total: 1 }, { currency: 'eur' },
    { metadata: { order_id: order.id, watch_id: 'other' } }, { metadata: { order_id: 'other', watch_id: watch } },
    { customer_details: { email: 'other@example.invalid' } }, { customer_email: 'other@example.invalid' },
    { collected_information: null }, { collected_information: { shipping_details: { address: { country: 'US' } } } },
    { payment_intent: null }, { payment_intent: 'unexpanded' },
  ]) assert.equal(verifiedSurvey(order, { ...paid(), ...change } as Stripe.Checkout.Session, now), null);
  for (const change of [{ status: 'failed' }, { amount_received: 0 }, { latest_charge: 'unexpanded' }]) {
    const s = paid();
    Object.assign(s.payment_intent, change);
    assert.equal(verifiedSurvey(order, s, now), null);
  }
  for (const change of [{ refunded: true }, { amount_refunded: 1 }, { disputed: true }, { paid: false },
    { captured: false }, { amount_captured: 40 }, { status: 'failed' }, { livemode: false }]) {
    const s = paid();
    Object.assign((s.payment_intent as Stripe.PaymentIntent).latest_charge, change);
    assert.equal(verifiedSurvey(order, s, now), null);
  }
  for (const change of [{ payment_method: 'eBay' }, { payment_status: 'Failed' }, { payment_status: 'Pending' },
    { amount: 0 }, { google_review_offered_at: new Date().toISOString() }, { client_email: '' }])
    assert.equal(verifiedSurvey({ ...order, ...change }, paid(), now), null);
});

test('the API accepts only a signed same-origin request, never a client-supplied survey', async () => {
  const services = { database(): never { assert.fail('No DB lookup allowed'); },
    retrieve(): never { assert.fail('No Stripe call allowed'); } };
  for (const req of [request(''), request(proof + 'x'), request(proof, { session_id: id + '2' }),
    request(proof, { session_id: id, email: 'other@example.invalid' }), request(proof, { order_id: order.id }),
    request(proof, undefined, 'https://other.example'), new Request(DEFAULT_ORIGIN)]) {
    const result = await confirm(req, services);
    assert([204, 400, 403, 405].includes(result.status));
    assert.equal(await result.text(), '');
    assert.equal(result.headers.get('access-control-allow-origin'), null);
    assert.equal(result.headers.get('cache-control'), 'private, no-store');
  }
});

test('the webhook must win first, then exactly one tab receives only the five Google fields', async t => {
  const row = { ...order, payment_status: 'Pending' };
  let reads = 0, writes = 0, retrievals = 0;
  const sessions = Object.getPrototypeOf(new Stripe('fixture').checkout.sessions);
  t.mock.method(sessions, 'retrieve', async (key: string, options: unknown) => {
    retrievals++;
    assert.equal(key, id);
    assert.deepEqual(options, { expand: ['payment_intent.latest_charge'] });
    return paid();
  });
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(url.origin, config.SUPABASE_URL);
    assert.equal(url.pathname, '/rest/v1/orders');
    assert.equal(url.searchParams.get('stripe_session_id'), 'eq.' + id);
    if (init.method === 'GET') {
      reads++;
      return Response.json([{ ...row }]);
    }
    assert.equal(init.method, 'PATCH');
    assert.equal(url.searchParams.get('google_review_offered_at'), 'is.null');
    assert.equal(url.searchParams.get('payment_status'), 'eq.Paid');
    assert.equal(url.searchParams.get('id'), 'eq.' + order.id);
    const delta = JSON.parse(String(init.body));
    assert.deepEqual(Object.keys(delta), ['google_review_offered_at']);
    if (row.google_review_offered_at) return Response.json([]);
    writes++;
    Object.assign(row, delta);
    return Response.json([{ id: row.id, client_email: row.client_email }]);
  });
  assert.equal((await confirm(request())).status, 202);
  assert.equal(retrievals, 0);
  row.payment_status = 'Paid';
  const results = await Promise.all([confirm(request()), confirm(request())]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 204]);
  const success = results.find(r => r.status === 200)!;
  assert.match(success.headers.get('set-cookie') || '', /Max-Age=0/);
  assert.deepEqual(await success.json(), {
    merchant_id: 42, order_id: order.id, email: order.client_email, delivery_country: 'GB',
    estimated_delivery_date: estimatedDelivery(new Date(created * 1000)),
  });
  assert.equal((await confirm(request())).status, 204);
  assert.equal(reads, 4);
  assert.equal(writes, 1);
});

test('the migration is repeatable and one paid invitation wins without changing payment or stock', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create function auth.role() returns text language sql stable as $$ select null::text $$;
    `);
    for (const file of ['schema', 'google-search-upgrade', 'google-customer-reviews', 'google-customer-reviews']) {
      await db.exec((await readFile('supabase/' + file + '.sql', 'utf8'))
        .replace('create extension if not exists pgcrypto;', ''));
    }
    await db.query("insert into watches(id,brand,model,price) values ($1,'Fixture','Example',215)", [watch]);
    const result = await db.query<{ id: string }>(
      "select reserve_watch_checkout($1,$2)->'order'->>'id' as id",
      [watch, JSON.stringify({ client_email: order.client_email })],
    );
    const key = result.rows[0].id;
    await db.query('update orders set stripe_session_id=$1 where id=$2', [id, key]);
    const claim = () => db.query(`
      update orders set google_review_offered_at=now()
      where id=$1 and stripe_session_id=$2 and payment_method='Stripe Checkout' and payment_status='Paid'
        and watch_id=$3 and amount=215 and google_review_offered_at is null returning id
    `, [key, id, watch]);
    assert.equal((await claim()).rows.length, 0);
    await db.query("select complete_watch_checkout($1,$2,$3,21500,'gbp')", [key, watch, id]);
    assert.equal((await claim()).rows.length, 1);
    assert.equal((await claim()).rows.length, 0);
    assert.deepEqual((await db.query(`
      select o.payment_status,w.status from orders o join watches w on w.id=o.watch_id
    `)).rows, [{ payment_status: 'Paid', status: 'Sold' }]);
    // Even with table-level grants, normal users cannot reset a claim under existing RLS policies.
    await db.exec('grant usage on schema public,auth to authenticated; grant select,update on orders to authenticated; set role authenticated;');
    assert.equal((await db.query('update orders set google_review_offered_at=null returning id')).rows.length, 0);
  } finally {
    await db.close();
  }
});

test('failure to reach a provider never sends checkout data back to the browser', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const broken = { database(): never { throw Error(order.client_email); }, retrieve(): never { assert.fail(); } };
  const res = await confirm(request(), broken);
  assert.equal(res.status, 503);
  assert.equal(await res.text(), '');
  assert.deepEqual(warn.mock.calls[0].arguments, ['Order confirmation check unavailable']);
});

test('the deployed handler also requires a published production deploy', async () => {
  for (const [context, published] of [['deploy-preview', true], ['production', false], ['branch-deploy', false]]) {
    const res = await endpoint(request(), { deploy: { context, published } } as any);
    assert.equal(res.status, 403);
    assert.equal(await res.text(), '');
  }
});
