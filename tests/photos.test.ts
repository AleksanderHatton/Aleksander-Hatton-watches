import assert from 'node:assert/strict';
import test from 'node:test';
import { photoSource, publicPhoto } from '../netlify/functions/lib/photos';
import watchPhoto from '../netlify/functions/watch-photo.mts';
import { sitemapXml } from '../netlify/functions/sitemap';
import { feedItems } from '../netlify/functions/products-feed';

const file = '10000000-1000-4000-8000-100000000001.jpg';
const site = 'https://example.co.uk';
const project = 'https://example.supabase.co';
const original = project + '/storage/v1/object/public/watch-images/catalogue/' + file;
const local = site + '/watch-photos/' + file;

test('only immutable public catalogue photos use the shop domain, with no changes to the inventory', async (t) => {
  const previous = process.env.SUPABASE_URL;
  process.env.SUPABASE_URL = project;
  t.after(() => {
    if (previous === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previous;
  });
  assert.equal(photoSource(file), original);
  assert.equal(publicPhoto(original, site), local);
  assert.equal(publicPhoto(original + '?token=example', site), original + '?token=example');
  assert.equal(photoSource('../private.jpg'), '');
  assert.equal(photoSource('video.mp4'), '');
  const row = {
    id: '123',
    brand: 'Example',
    model: 'Diver',
    images: [original],
    image: original,
    price: 325,
    status: 'Available',
  };
  const xml = sitemapXml([row], site)!;
  const feed = feedItems([row], site);
  for (const output of [xml, feed]) {
    assert(output.includes(local));
    assert(!output.includes(project));
  }
  assert.equal(row.image, original);

  const bytes = new Uint8Array([255, 216, 1, 2, 255, 217]);
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, original);
    assert.equal(options.headers, undefined);
    assert.equal(options.redirect, 'error');
    return new Response(bytes, { headers: { 'content-type': 'image/jpeg', 'x-robots-tag': 'none' } });
  });
  assert.equal((await watchPhoto(new Request(site + '/watch-photos/video.mp4'))).status, 404);
  assert.equal((await watchPhoto(new Request(local, { method: 'POST' }))).status, 405);
  assert.equal(fetch.mock.callCount(), 0);
  const response = await watchPhoto(new Request(local, { headers: { cookie: 'private' } }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/jpeg');
  assert(response.headers.get('netlify-cdn-cache-control')?.includes('durable'));
  if (!process.env.CONTEXT || process.env.CONTEXT === 'production')
    assert(!response.headers.has('x-robots-tag'));
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  assert.equal((await watchPhoto(new Request(local, { method: 'HEAD' }))).body, null);
  assert.equal(fetch.mock.callCount(), 2);
});
