import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import { handler as checkout } from '../netlify/functions/create-checkout-session';
import { handler as webhook } from '../netlify/functions/stripe-webhook';
import { handler as reconcile } from '../netlify/functions/reconcile-checkouts';

// All clients are mocked. Use the SDK's offline test-signature facility.
const dbUrl = 'https://store.example.invalid';
const secret = 'synthetic-signature-fixture';
Object.assign(process.env, {
  STRIPE_SECRET_KEY: 'fixture', STRIPE_WEBHOOK_SECRET: secret,
  SUPABASE_URL: dbUrl, SUPABASE_SERVICE_ROLE_KEY: 'fixture',
  GOOGLE_CUSTOMER_REVIEWS_ENABLED: 'false', RESEND_API_KEY: '',
});
const stripe = new Stripe('fixture');
const sessions = Object.getPrototypeOf(stripe.checkout.sessions);
const watch = '11111111-1111-4111-8111-111111111111';
const order = '22222222-2222-4222-8222-222222222222';
const session = {
  id: 'cs_test_fixture', livemode: false, mode: 'payment', status: 'complete',
  payment_status: 'paid', currency: 'gbp', amount_total: 19500, metadata: { order_id: order, watch_id: watch },
};
const sensitive = 'provider-only-marker';

function event(type: string, patch: Record<string, unknown> = {}, encoded = false) {
  const payload = JSON.stringify({ type, livemode: false, data: { object: { ...session, ...patch } } });
  return {
    httpMethod: 'POST', isBase64Encoded: encoded,
    body: encoded ? Buffer.from(payload).toString('base64') : payload,
    headers: { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload, secret }) },
  };
}

function database(t: TestContext, response: (path: string, body: any, method: string) => Response) {
  const paths: string[] = [];
  const logs: unknown[] = [];
  t.mock.method(console, 'error', (...args: unknown[]) => logs.push(args));
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(url.origin, dbUrl);
    const path = url.pathname.replace('/rest/v1/', '');
    paths.push(path);
    return response(path, init.body ? JSON.parse(String(init.body)) : undefined, init.method || 'GET');
  });
  t.after(() => assert(!JSON.stringify(logs).includes(sensitive)));
  return paths;
}

test('webhook requires a signed payment and leaves delayed, unrelated or inconsistent sessions alone', async t => {
  const paths = database(t, () => Response.error());
  const completed = 'checkout.session.completed';
  assert.equal((await webhook({ ...event(completed), headers: {} })).statusCode, 400);
  assert.equal((await webhook(event(completed, { mode: 'subscription' }))).statusCode, 200);
  assert.equal((await webhook(event(completed, { payment_status: 'unpaid' }))).statusCode, 200);
  for (const bad of [{ livemode: true }, { amount_total: null }, { currency: 'usd' }, { status: 'open' }])
    assert.equal((await webhook(event(completed, bad))).statusCode, 500);
  assert.equal((await webhook(event('checkout.session.expired'))).statusCode, 500);
  assert.deepEqual(paths, []);
});

test('webhook honours the atomic duplicate result, retries database failures and releases confirmed failures only', async t => {
  const actions: any[] = [];
  database(t, (path, body) => {
    actions.push({ path, body });
    if (actions.length === 1) return Response.json({ message: sensitive }, { status: 400 });
    return Response.json({ duplicate: true });
  });
  const paid = event('checkout.session.async_payment_succeeded', {}, true);
  const failed = await webhook(paid);
  assert.equal(failed.statusCode, 500);
  assert(!failed.body.includes(sensitive));
  assert.equal((await webhook(paid)).statusCode, 200);
  assert.equal((await webhook(event('checkout.session.async_payment_failed', { payment_status: 'unpaid' }))).statusCode, 200);
  assert.equal((await webhook(event('checkout.session.expired', { status: 'expired', payment_status: 'unpaid' }))).statusCode, 200);
  const complete = { path: 'rpc/complete_watch_checkout', body: {
    p_order: order, p_watch: watch, p_session: session.id, p_amount: 19500, p_currency: 'gbp',
  } };
  const release = { path: 'rpc/release_watch_checkout', body: { p_order: order, p_session: session.id } };
  assert.deepEqual(actions, [complete, complete, release, release]);
});

test('checkout retains an uncertain reservation and requires confirmed expiry before compensating', async t => {
  const paths = database(t, path => {
    if (path === 'rpc/reserve_watch_checkout') return Response.json({
      order: { id: order, amount: 195 }, watch: { id: watch, brand: 'Fixture', model: 'Example' },
    });
    if (path === 'ebay_listings') return Response.json([]);
    if (path === 'orders') return Response.json({ message: sensitive }, { status: 400 });
    return Response.json(true);
  });
  const keys: string[] = [];
  t.mock.method(sessions, 'create', async (_params: unknown, options: any) => {
    keys.push(options.idempotencyKey);
    if (keys.length === 1) throw new Error(sensitive);
    return session;
  });
  let expiries = 0;
  t.mock.method(sessions, 'expire', async () =>
    ++expiries === 1 ? session : { ...session, status: 'expired', payment_status: 'unpaid' });
  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await checkout({ httpMethod: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ watchId: watch, clientName: 'Fixture', clientEmail: 'fixture@example.invalid',
        clientPhone: '000', clientAddress: 'Example', clientCity: 'Example', clientPostcode: 'EXAMPLE' }),
    });
    assert.equal(response.statusCode, 500);
    assert(!response.body.includes(sensitive));
    assert.equal(paths.filter(p => p === 'rpc/release_watch_checkout').length, attempt === 3 ? 1 : 0);
  }
  assert.deepEqual(keys, Array(3).fill('watch-order-' + order));
  assert.equal(expiries, 2);
});

const pending = {
  id: order, watch_id: watch, stripe_session_id: null,
  created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
};

test('reconciliation keeps stock on capped, failed or stalled lookups and releases only on an exhaustive miss', async t => {
  const paths = database(t, path => path === 'orders' ? Response.json([pending]) : Response.json(true));
  let pages = 0;
  let scenario = '';
  t.mock.method(sessions, 'list', async (params: any) => {
    pages++;
    if (scenario === 'network') throw new Error(sensitive);
    if (scenario === 'exhausted' && params.starting_after === '1') return { has_more: false, data: [] };
    return { has_more: true, data: [{ id: scenario === 'stalled' ? 'same' : String(pages) }] };
  });
  for (const [name, count] of Object.entries({ network: 1, stalled: 2, capped: 5, exhausted: 2 })) {
    scenario = name;
    pages = 0;
    paths.length = 0;
    await reconcile();
    assert.equal(pages, count);
    assert.deepEqual(paths, name === 'exhausted' ? ['orders', 'rpc/release_watch_checkout'] : ['orders']);
  }
});

test('reconciliation only completes a matching paid session and preserves delayed payments', async t => {
  const paths = database(t, path => path === 'orders'
    ? Response.json([{ ...pending, stripe_session_id: session.id }]) : Response.json({ duplicate: true }));
  let value: unknown;
  t.mock.method(sessions, 'retrieve', async () => value);
  for (value of [null, { ...session, payment_status: 'unpaid' }, { ...session, amount_total: null },
    { ...session, metadata: { order_id: order, watch_id: 'other' } }, { ...session, id: 'other' }]) {
    paths.length = 0;
    await reconcile();
    assert.deepEqual(paths, ['orders']);
  }
  value = session;
  paths.length = 0;
  await reconcile();
  assert.deepEqual(paths, ['orders', 'rpc/complete_watch_checkout']);
});
