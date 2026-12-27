import { strict as assert } from 'node:assert';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { allWatches } from '../netlify/functions/_catalogue';
import {
  checkRateLimit, customerOrder, customerValuation, fromValuation, historyFilter, json,
  requireBody, toValuation,
} from '../netlify/functions/_shared';
import { storefrontHeaders } from '../netlify/functions/page';
import { emptyPage, routeFor } from '../src/shared/catalogue';
import Storefront from '../src/components/Storefront';

test('staff notes and private storage links stay out of customer account responses', () => {
  const row = {
    id: 'fixture', email: 'owner@example.invalid', admin_notes: 'Internal', photos: { front: 'private' },
    phone: 'Private', brand: 'Example', status: 'Offered',
  };
  assert.equal(toValuation(row).adminNotes, 'Internal');
  assert.deepEqual(toValuation(row).photos, row.photos);
  const summary = customerValuation(row);
  assert.equal(summary.status, 'Offered');
  for (const field of ['adminNotes', 'photos', 'phone', 'location']) assert(!Object.hasOwn(summary, field));
  const order = customerOrder({ client_address: 'Private', watch_details: { price: 250, notes: 'Private' } });
  assert.equal(order.watchDetails.price, 250);
  assert(!JSON.stringify(order).includes('Private'));
});

test('guest history requires a confirmed matching address and an unowned record', () => {
  const account = { id: 'fixture', email: 'Owner@Example.invalid' };
  assert.equal(historyFilter(account, 'email'), 'user_id.eq.fixture');
  const verified = { ...account, email_confirmed_at: '2026-01-01' };
  for (const column of ['email', 'client_email'] as const) {
    assert.equal(historyFilter(verified, column),
      'user_id.eq.fixture,and(user_id.is.null,' + column + '.eq."owner@example.invalid")');
  }
});

test('valuation column permissions survive a repeated migration and preserve staff API access', async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb); create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;');
    const schema = await readFile('supabase/schema.sql', 'utf8');
    await db.exec(schema.replace('create extension if not exists pgcrypto;', ''));
    await db.exec('grant select on public.valuations to anon, authenticated, service_role');
    const permissions = await readFile('supabase/valuation-privacy.sql', 'utf8');
    await db.exec(permissions);
    await db.exec(permissions);
    const result = await db.query(`select
      has_column_privilege('anon','public.valuations','id','select') anon,
      has_column_privilege('authenticated','public.valuations','brand','select') brand,
      has_column_privilege('authenticated','public.valuations','photos','select') photos,
      has_column_privilege('authenticated','public.valuations','admin_notes','select') notes,
      has_table_privilege('service_role','public.valuations','select') server,
      (select relrowsecurity from pg_class where oid='public.valuations'::regclass) rls`);
    assert.deepEqual(result.rows[0], { anon: false, brand: true, photos: false, notes: false, server: true, rls: true });
  } finally {
    await db.close();
  }
});

test('only form photo slots and signed storage path formats are accepted', () => {
  const photos = { front: 'submissions/2026-12/00000000-0000-4000-8000-000000000000.jpg', back: '' };
  assert.deepEqual(fromValuation({ photos }).photos, photos);
  assert.throws(() => fromValuation({ photos: { foo: photos.front } }), { statusCode: 400 });
  assert.throws(() => fromValuation({ photos: { front: 'https://example.invalid/image.jpg' } }), { statusCode: 400 });
  assert.deepEqual(requireBody({ body: '{"details":{"label":"Café"}}' }).details, { label: 'Café' });
  assert.throws(() => requireBody({ body: JSON.stringify({ details: { prototype: 'reserved' } }) }), { statusCode: 400 });
  assert.throws(() => requireBody({ body: JSON.stringify({ name: 'é'.repeat(51000) }) }), { statusCode: 413 });
  assert.equal(routeFor('/policies/constructor').kind, 'notfound');
});

test('rate counters stay independent, bounded and ignore forwarded address lists', () => {
  const visit = (ip: string, key = 'test') => checkRateLimit({ headers: { 'x-nf-client-connection-ip': ip } }, key, 2);
  const forwarded = (address: string) => checkRateLimit({ headers: { 'x-forwarded-for': address } }, 'fallback', 1);
  forwarded('192.0.2.1');
  assert.throws(() => forwarded('192.0.2.2'), { statusCode: 429 });
  for (let i = 0; i < 5005; i++) visit('2001:db8::' + (i + 1).toString(16));
  visit('192.0.2.1');
  visit('192.0.2.1');
  visit('192.0.2.2');
  assert.throws(() => visit('192.0.2.1'), { statusCode: 429 });
  visit('192.0.2.1', 'separate-form');
});

test('catalogue scans finish normally and stop on a repeated page', async () => {
  const first = Array.from({ length: 1000 }, (_, i) => ({ id: String(i).padStart(4, '0') }));
  let repeat = false;
  const q: any = {
    from: () => q, select: () => q, or: () => q, order: () => q,
    range: async (start: number) => {
      assert(start <= 1000);
      return { data: start && !repeat ? [{ id: '1000' }] : first };
    },
  };
  assert.equal((await allWatches(q)).length, 1001);
  repeat = true;
  await assert.rejects(allWatches(q), /did not advance/);
});

test('dynamic storefront and account responses have explicit browser protections', () => {
  assert.match(storefrontHeaders['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.match(storefrontHeaders['Content-Security-Policy'], /script-src 'self';/);
  assert.match(storefrontHeaders['Cache-Control'], /no-store/);
  assert.equal(json(200, {}).headers['X-Content-Type-Options'], 'nosniff');
  assert.match(json(200, {}).headers['Cache-Control'], /no-store/);
});

test('keyboard navigation has a focus target and watch photos use recorded details', () => {
  const data = emptyPage('/shop');
  data.watches = [{
    id:'11111111-1111-4111-8111-111111111111', brand:'Example', model:'Test', reference:'R1',
    dialColour:'Blue', material:'Steel', year:'Unknown', condition:'Good', box:'No', papers:'No',
    price:195, image:'https://example.invalid/test.jpg', images:[], status:'Available', description:'', createdAt:'',
  }];
  const html = renderToStaticMarkup(React.createElement(Storefront, { data }));
  assert.match(html, /<main id="main" tabindex="-1"/i);
  assert.match(html, /<h2 class="sr-only">Watch listings<\/h2>/);
  assert.match(html, /alt="Example Test R1, Blue dial, Steel case"/);
  for (const tag of html.match(/<img\b[^>]*>/g) || []) assert.match(tag, /\balt="/);
});
