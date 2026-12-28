import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { screenSignupPassword } from '../src/lib/password-screening';

// Synthetic fixtures only. Every test replaces fetch before calling the helper.
const fixture = 'sample text for a test 🕰';
const digest = createHash('sha1').update(fixture).digest('hex').toUpperCase();
const other = 'F'.repeat(35);
const check = (value: string) => screenSignupPassword(value, new AbortController().signal);

test('the lookup sends only a five-character prefix and rejects a local suffix match', async t => {
  const calls: [string, RequestInit][] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    calls.push([url, options]);
    return new Response(`${other}:24\r\n${digest.slice(5).toLowerCase()}:1\r\n`);
  });
  assert.equal(await check(fixture), 'breached');
  assert.equal(calls.length, 1);
  const [url, options] = calls[0];
  assert.equal(url, 'https://api.pwnedpasswords.com/range/' + digest.slice(0, 5));
  assert.equal(options.body, undefined);
  assert.deepEqual(options.headers, { 'Add-Padding': 'true' });
  assert.equal(options.credentials, 'omit');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.equal(options.cache, 'no-store');
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal instanceof AbortSignal);
});

test('a matching padding row with zero occurrences is ignored', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(`${digest.slice(5)}:0\n${other}:912\n`));
  assert.equal(await check(fixture), 'clear');
});

test('signup counts code points and UTF-8 bytes before making a request', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(`${other}:5`));
  assert.equal(await check('💡'.repeat(14)), 'too-short');
  assert.equal(await check('💡'.repeat(18) + 'x'), 'too-long');
  assert.equal(await check('x'.repeat(73)), 'too-long');
  assert.equal(mock.mock.callCount(), 0);
  assert.equal(await check('💡'.repeat(14) + 'a'), 'clear');
  assert.equal(await check('💡'.repeat(17) + 'abcd'), 'clear');
  assert.equal(mock.mock.callCount(), 2);
});

test('service failures never count as a pass and only longer passphrases get an offline option', async t => {
  const fixtures = [
    () => new Response('', { status: 503 }),
    () => new Response(''),
    () => new Response(`${other}:7\nmalformed`),
    () => new Response(`${other}:0`),
    () => { throw new Error('Offline fixture'); },
  ];
  let respond: () => Response;
  t.mock.method(globalThis, 'fetch', async () => respond());
  for (respond of fixtures) {
    assert.equal(await check('abcdefghijklmnopqrs'), 'unavailable');
    assert.equal(await check('abcdefghijklmnopqrst'), 'offer-offline');
  }
});

test('closing signup aborts a pending check and does not grant a fallback', async t => {
  const parent = new AbortController();
  t.mock.method(globalThis, 'fetch', (_url: string, { signal }: RequestInit) => {
    parent.abort();
    return Promise.reject(signal?.reason);
  });
  assert.equal(await screenSignupPassword(fixture, parent.signal), 'unavailable');
});

test('a slow request is cancelled after four seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let aborted = false;
  t.mock.method(globalThis, 'fetch', (_url: string, { signal }: RequestInit) =>
    new Promise<Response>((_, reject) => {
      signal!.addEventListener('abort', () => { aborted = true; reject(signal!.reason); });
      t.mock.timers.tick(4000);
    })
  );
  assert.equal(await check(fixture), 'offer-offline');
  assert.equal(aborted, true);
});
