import test from 'node:test';
import assert from 'node:assert/strict';
import { errorResponse, getRequester, json, requireBody } from '../netlify/functions/_shared';
import { confirmationHeaders, storefrontHeaders } from '../netlify/functions/page';
import runStock from '../netlify/functions/ebay-sync.mts';
import runMedia from '../netlify/functions/ebay-media-sync.mts';
import { exchangeToken, trading } from '../netlify/functions/ebay/client';
import { getVideo } from '../netlify/functions/ebay/media';
import { DEFAULT_ORIGIN } from '../src/shared/catalogue';

const scoped = async (settings: Record<string, string>, run: () => Promise<void>) => {
  const previous = process.env;
  process.env = { ...previous, ...settings };
  try { await run(); } finally { process.env = previous; }
};

test('JSON replies keep a private browser policy even without site configuration', async () => {
  await scoped({ SITE_URL: '', URL: '' }, async () => {
    for (const site of ['', '*', 'http://shop.example', 'https://shop.example/']) {
      process.env.SITE_URL = site;
      const h = new Headers(json(200, {}).headers);
      assert.equal(h.get('access-control-allow-origin'), site.startsWith('https:') ? 'https://shop.example' : null);
      assert.equal(h.get('referrer-policy'), 'no-referrer');
      assert.match(h.get('content-security-policy')!, /default-src 'none'/);
      assert.match(h.get('cache-control')!, /no-store/);
    }
  });
  for (const h of [storefrontHeaders, confirmationHeaders()]) {
    assert.match(h['Strict-Transport-Security'], /max-age=31536000/);
    assert.match(h['Content-Security-Policy'], /base-uri 'none'/);
    assert.equal(h['X-Frame-Options'], 'DENY');
  }
});

test('form handlers accept JSON with charset, reject incompatible media types', () => {
  const body = '{"name":"Sample"}';
  assert.equal(requireBody({ headers: { 'Content-Type': 'application/json; charset=utf-8' }, body }).name, 'Sample');
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data']) {
    assert.throws(() => requireBody({ headers: { 'content-type': type }, body }), { statusCode: 415 });
  }
});

test('invalid or unavailable accounts cannot be silently treated as guests', async () => {
  const visitor = await getRequester({}, {} as any);
  assert.deepEqual(visitor, { user: null, profile: null, isAdmin: false });
  const event = { headers: { authorization: 'Bearer fixture' } };
  for (const [status, expected] of [[401, 401], [429, 503], [503, 503]]) {
    const db = { auth: { getUser: async () => ({ data: { user: null }, error: { status } }) } };
    await assert.rejects(getRequester(event, db as any), { statusCode: expected });
  }
  const row = { data: { id: 'customer', role: 'customer' }, error: null as null | object };
  const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => row };
  const db = { auth: { getUser: async () => ({ data: { user: { id: 'customer' } } }) }, from: () => chain };
  assert.equal((await getRequester(event, db as any)).isAdmin, false);
  row.error = { message: 'Service temporarily unavailable' };
  await assert.rejects(getRequester(event, db as any), { statusCode: 503 });
});

test('unexpected errors do not put provider details into logs or API replies', t => {
  const logger = t.mock.method(console, 'error', () => {});
  const result = errorResponse(new Error('Customer fixture@example.test'));
  assert.equal(result.statusCode, 500);
  assert.doesNotMatch(result.body, /fixture/);
  assert.deepEqual(logger.mock.calls.map(c => c.arguments), [['Application request failed.']]);
});

test('signed jobs and seller calls stay on their designated HTTPS origins', async t => {
  await scoped({ SITE_URL: DEFAULT_ORIGIN + '/', CONTEXT: 'production', EBAY_ENVIRONMENT: 'production',
    EBAY_CLIENT_ID: 'fixture', EBAY_CLIENT_SECRET: 'fixture', EBAY_RUNAME: 'fixture',
    EBAY_TOKEN_ENCRYPTION_KEY: 'a'.repeat(64) }, async () => {
    const calls: [string, RequestInit][] = [];
    t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response(null, { status: url.startsWith(DEFAULT_ORIGIN) ? 202 : 503 });
    });
    await runStock();
    await runMedia();
    await assert.rejects(exchangeToken({}));
    await assert.rejects(trading('fixture', 'GetUser', ''));
    await assert.rejects(getVideo('fixture', '123456789012'));
    assert.deepEqual(calls.map(([url]) => new URL(url).origin), [
      DEFAULT_ORIGIN, DEFAULT_ORIGIN, 'https://api.ebay.com', 'https://api.ebay.com', 'https://apim.ebay.com',
    ]);
    for (const [, options] of calls) assert.equal(options.redirect, 'error');
    process.env.SITE_URL = 'https://preview.example';
    await assert.rejects(runStock(), /canonical/);
    await assert.rejects(runMedia(), /canonical/);
    assert.equal(calls.length, 5);
  });
});
