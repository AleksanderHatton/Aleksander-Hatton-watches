import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { conditionRoute, parseDetails, fullWatch } from '../netlify/functions/_condition';
import { toWatch, fromWatch } from '../netlify/functions/_shared';
import { renderDocument } from '../netlify/functions/page';
import { emptyPage, metadata } from '../src/shared/catalogue';
import { reportUrl, conditionText, fitRows } from '../src/shared/condition';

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
  } finally {
    await db.close();
  }
});
