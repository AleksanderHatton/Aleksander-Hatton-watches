import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { conditionRoute, parseDetails, fullWatch } from '../netlify/functions/_condition';
import { toWatch, fromWatch } from '../netlify/functions/_shared';
import { renderDocument } from '../netlify/functions/page';
import { inventoryList } from '../src/shared/inventory';
import { emptyPage, metadata, schema } from '../src/shared/catalogue';
import { reportUrl, conditionText, fitRows, reportRef } from '../src/shared/condition';

const id = '11111111-1111-4111-8111-111111111111';
const row = {
  id,
  brand: 'Example',
  model: 'Automatic',
  status: 'Available',
  price: 450,
  image: 'https://example.com/watch.jpg',
  description: '• Watch Name: Test\n• Condition: Fine scratches.\n• Box: No',
  watch_condition_reports: {
    details: { maxWrist: '188', observations: 'Private observation', rate: '0', beatError: '0.2' },
    video_path: 'clips/' + id + '.mp4',
  },
};
const w = toWatch(row);
test('stock numbers match on listings, enquiries, reports and inventory and cannot be edited', () => {
  const record = { ...row, watch_stock_numbers: { stock_number: 'AH00002' } };
  const listing = toWatch(record);
  assert.equal(listing.stockNumber, 'AH00002');
  assert.equal(reportRef(fullWatch(record)), 'AH00002');
  const page = emptyPage('/watch/' + id);
  page.watch = listing;
  const html = renderDocument('<title></title><!--SEO_HEAD--><div id="root"></div>', page);
  assert.match(html, /Stock ID (?:<!-- -->)?AH00002/);
  assert.match(html, /stock=AH00002/);
  assert.doesNotMatch(html, /AHW-11111111|stock=11111111/);
  assert.equal(schema(page)['@graph'].find(item => item['@type'] === 'Product').sku, 'AH00002');
  assert.equal('stock_number' in fromWatch({ ...row, stockNumber: 'AH00015', stock_number: 'AH00015' }), false);
  const dealer = fullWatch(record, true);
  assert.equal(dealer.stockNumber, 'AH00002');
  const other = { ...dealer, stockNumber: 'AH00001' };
  const history = { ...dealer, reference: 'CAH1110', stockNumber: undefined };
  const stock = [history, dealer, other];
  assert.deepEqual(inventoryList(stock, '  ah00002  '), [dealer]);
  assert.deepEqual(inventoryList(stock, 'ah'), [other, dealer]);
  assert.deepEqual(inventoryList(stock, 'Example automatic'), [other, dealer, history]);
  assert.deepEqual(inventoryList(stock, 'AH00009'), []);
  assert.deepEqual(stock, [history, dealer, other]);
});
test('listing exposes fit and teaser, while video, readings and observations stay private', () => {
  const d = emptyPage('/watch/' + id);
  d.watch = w as any;
  const output = renderDocument('<title></title><!--SEO_HEAD--><div id="root"></div>', d);
  assert.match(output, /188 mm/);
  assert.match(output, /Request video &amp; report/);
  assert.doesNotMatch(output, /clips\/|Private observation|beatError|<video|video_path|videoPath/);
  assert.equal(conditionText(d.watch), 'Fine scratches.');
  assert.deepEqual(fitRows(d.watch), [['Max wrist size', '188 mm']]);
  const gated = emptyPage(reportUrl(w));
  assert.equal(gated.route.kind, 'condition');
  assert.equal(metadata(gated).noindex, true);
  assert.doesNotMatch(renderDocument('<div id="root"></div>', gated), /Private observation|clip[s]\/|188 mm/);
  assert.equal(fullWatch(row, true).videoPath, row.watch_condition_reports.video_path);
  assert.equal(fullWatch(row).videoPath, undefined);
});
test('admin report validation accepts zero readings and rejects impossible measurements or unrecorded approvals', () => {
  assert.deepEqual(
    parseDetails({ maxWrist: '192.5', rate: '-1.8', beatError: '0', positions: '6', serial: 'secret' }),
    { maxWrist: '192.5', rate: '-1.8', beatError: '0', positions: '6' },
  );
  for (const invalid of [
    { maxWrist: '-1' },
    { thickness: 'thick' },
    { inspectionStatus: 'Approved' },
    { inspectionDate: '2024-02-30' },
    { positions: '7' },
    { amplitude: '390' },
  ])
    assert.throws(() => parseDetails(invalid));
});
test('access requires an email and is bound to one watch, a server-side expiry and a hashed ticket', async () => {
  let entry: any;
  let signCount = 0;
  const db: any = {
    from(name: string) {
      const values: any = {};
      return {
        insert(x: any) {
          entry = { ...x, created_at: new Date().toISOString() };
          return { error: null };
        },
        select() {
          return this;
        },
        eq(k: string, v: any) {
          values[k] = v;
          return this;
        },
        gt(k: string, v: any) {
          values[k] = v;
          return this;
        },
        maybeSingle() {
          if (name === 'watches') return { data: row };
          const allowed =
            entry &&
            values.watch_id === entry.watch_id &&
            values.ticket_hash === entry.ticket_hash &&
            entry.created_at > values.created_at;
          return { data: allowed ? { id: 'ok' } : null };
        },
      };
    },
    storage: {
      from: (name: string) => ({
        createSignedUrl(path: string, ttl: number) {
          assert.equal(name, 'condition-videos');
          assert.equal(path, row.watch_condition_reports.video_path);
          assert.equal(ttl, 1800);
          signCount++;
          return { data: { signedUrl: 'https://example.com/private.mp4' } };
        },
      }),
    },
  };
  const request = (email: string, company = '') =>
    conditionRoute({ httpMethod: 'POST', body: JSON.stringify({ email, company }) }, db, id, false);
  const open = (cookie: string, target = id) =>
    conditionRoute({ httpMethod: 'GET', headers: { cookie } }, db, target, false);
  assert.equal((await request('bogus')).statusCode, 400);
  assert.equal((await request('test@example.com', 'spam')).statusCode, 400);
  assert.equal((await open('')).statusCode, 401);
  const res = await request('TEST@EXAMPLE.COM');
  const cookie = (res.headers as any)['Set-Cookie'];
  assert.match(cookie, /HttpOnly; SameSite=Lax/);
  assert.match(cookie, new RegExp('Path=/api/condition/' + id + ';'));
  assert.equal(entry.email, 'test@example.com');
  assert(!cookie.includes(entry.ticket_hash));
  assert(!res.body.includes('test@example'));
  assert.equal((await open(cookie, id.replace('1', '2'))).statusCode, 401);
  assert.equal(signCount, 0);
  const report = await open(cookie);
  assert.equal(report.statusCode, 200);
  assert.equal(signCount, 1);
  assert.equal(JSON.parse(report.body).watch.report.rate, '0');
  assert.equal(JSON.parse(report.body).watch.videoPath, undefined);
  entry.created_at = '2001-01-01';
  assert.equal((await open(cookie)).statusCode, 401);
});
test('report storage is private and a failed report write rolls the watch edit back', async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;create function auth.role() returns text language sql stable as $$select 'anon'::text$$;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text);",
    );
    for (const file of [
      'schema',
      'google-search-upgrade',
      'ebay-integration',
      'condition-reports',
      'condition-reports',
    ]) {
      await db.exec(
        (await readFile('supabase/' + file + '.sql', 'utf8')).replace(
          'create extension if not exists pgcrypto;',
          '',
        ),
      );
    }
    const bucket = await db.query<any>('select * from storage.buckets');
    assert.equal(bucket.rows[0].public, false);
    const access = await db.query<any>(
      "select has_table_privilege('anon','condition_report_requests','SELECT') as a,has_table_privilege('authenticated','watch_condition_reports','SELECT') as b,has_function_privilege('authenticated','save_watch_with_report(uuid,jsonb,jsonb,text)','EXECUTE') as c",
    );
    assert.deepEqual(access.rows[0], { a: false, b: false, c: false });
    const write = async (key: string | null, brand: string, video: string | null) =>
      (
        await db.query<any>('select save_watch_with_report($1,$2,$3,$4) as record', [
          key,
          JSON.stringify(fromWatch({ ...row, brand })),
          JSON.stringify({ maxWrist: '180' }),
          video,
        ])
      ).rows[0].record;
    const watch = await write(null, 'Original', row.watch_condition_reports.video_path);
    assert.equal(watch.watch_condition_reports.details.maxWrist, '180');
    await assert.rejects(write(watch.id, 'Wrong', 'bad-path'));
    assert.equal((await db.query<any>('select brand from watches')).rows[0].brand, 'Original');
    const edited = await write(watch.id, 'Edited', null);
    assert.equal(edited.id, watch.id);
    assert.equal(edited.removed_video, row.watch_condition_reports.video_path);
    assert.equal(edited.watch_condition_reports.video_path, null);
    assert.equal((await db.query('select id from watches')).rows.length, 1);

    // Seed synthetic older records before installing the same migration used on the site.
    const legacyId = '2db122a3-37e4-47a1-a2da-489f0d3dc694';
    await db.query("insert into watches(id, brand, model, price, status, created_at) values ($1, 'Example', 'Archive', 10, 'Sold', '2001-01-01'), ($2, 'Example', 'Earlier', 10, 'Sold', '2002-01-01')", [legacyId, id]);
    const migration = await readFile('supabase/stock-numbers.sql', 'utf8');
    const assignments = async () => (await db.query<{watch_id: string, stock_number: string}>(
      'select watch_id, stock_number from watch_stock_numbers order by stock_number',
    )).rows.map(r => [r.watch_id, r.stock_number]);
    await db.exec(migration);
    await db.exec(migration);
    assert.deepEqual(await assignments(), [[id, 'AH00001'], [watch.id, 'AH00002']]);
    const perms = await db.query("select has_table_privilege('anon','watch_stock_numbers','SELECT') as visitor, has_table_privilege('authenticated','watch_stock_numbers','SELECT') as customer, has_table_privilege('service_role','watch_stock_numbers','SELECT') as backend");
    assert.deepEqual(perms.rows, [{ visitor: false, customer: false, backend: true }]);
    await write(watch.id, 'Changed', null);
    await db.query("update watches set status='Sold' where id=$1", [watch.id]);
    await db.query("update watches set status='Available' where id=$1", [watch.id]);
    await assert.rejects(write(null, 'Failed', 'bad-path'));
    const next = await write(null, 'Example', null);
    assert.deepEqual(await assignments(), [[id, 'AH00001'], [watch.id, 'AH00002'], [next.id, 'AH00003']]);
    await db.query('delete from watches where id=$1', [next.id]);
    await db.query("update watches set status='Available' where id=$1", [legacyId]);
    assert.deepEqual(await assignments(), [[id, 'AH00001'], [watch.id, 'AH00002'], [legacyId, 'AH00004']]);
  } finally {
    await db.close();
  }
});
