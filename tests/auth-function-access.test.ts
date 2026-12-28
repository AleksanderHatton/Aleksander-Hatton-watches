import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const sql = (name: string) => readFile(`supabase/${name}.sql`, 'utf8');
const customer = '00000000-0000-4000-8000-000000000001';
const staff = '00000000-0000-4000-8000-000000000002';

async function setup(db: PGlite) {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create role supabase_auth_admin;
    create role existing_worker;
    create schema auth;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create function auth.role() returns text language sql stable as $$
      select current_setting('request.jwt.claim.role',true)
    $$;
    create schema storage;
    create table storage.objects(bucket_id text, name text);
    alter table storage.objects enable row level security;
    create table storage.buckets(id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    grant usage on schema auth to anon, authenticated, supabase_auth_admin;
    grant insert on auth.users to supabase_auth_admin;
  `);
  await db.exec((await sql('schema')).replace('create extension if not exists pgcrypto;', ''));
  for (const name of ['google-search-upgrade', 'condition-reports', 'ebay-video-staging']) {
    await db.exec(await sql(name));
  }
  await db.exec(`
    grant usage on schema public, storage to anon, authenticated;
    grant select on public.watches, public.orders, public.profiles to anon, authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
    grant execute on function public.is_admin(), public.handle_new_user()
      to anon, authenticated, service_role, existing_worker;

    -- The three pre-existing catalogue image policies complement the three
    -- clip policies installed above. All six use the same policy helper.
    create policy image_insert on storage.objects for insert to authenticated
      with check (bucket_id='watch-images' and public.is_admin());
    create policy image_delete on storage.objects for delete to authenticated
      using (bucket_id='watch-images' and public.is_admin());
    create policy image_update on storage.objects for update to authenticated
      using (bucket_id='watch-images' and public.is_admin())
      with check (bucket_id='watch-images' and public.is_admin());

    insert into public.watches(brand,model,status,price) values
      ('Fixture','Listed','Available',100),('Fixture','Other','Sold',120);
  `);
}

async function bindings(db: PGlite) {
  return (await db.query<{dependents:number[]}>(`
    select p.oid, p.proname, p.proowner, p.prosrc, p.prosecdef,
      array_agg(distinct d.objid order by d.objid) as dependents
    from pg_proc p join pg_depend d on d.refobjid=p.oid
    where d.refclassid='pg_proc'::regclass
      and d.classid in ('pg_policy'::regclass, 'pg_trigger'::regclass)
      and p.proname in ('is_admin','handle_new_user')
    group by p.oid order by p.proname
  `)).rows;
}

test('function ACLs preserve signup and existing storefront, account and Storage policies', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await setup(db);
  const migration = await sql('auth-function-access');
  const before = await bindings(db);
  assert.deepEqual(before.map(row => row.dependents.length), [1,18]);

  // An unexpected target schema or textual caller must stop the entire change.
  await db.exec('create schema ahw_policy');
  await assert.rejects(db.exec(migration), /Unexpected ahw_policy/);
  await db.exec('rollback; drop schema ahw_policy');
  await db.exec('create function public.legacy_check() returns boolean language sql as $$ select public.is_admin() $$');
  await assert.rejects(db.exec(migration), /named is_admin/);
  await db.exec('rollback; drop function public.legacy_check()');
  assert.deepEqual(await bindings(db), before);

  // Check a late failure rolls back the move and the privilege changes.
  await db.exec('grant existing_worker to anon');
  await assert.rejects(db.exec(migration), /inherited privileges/);
  await db.exec('rollback; revoke existing_worker from anon');
  assert.equal((await db.query<{ns:string|null}>("select to_regnamespace('ahw_policy') as ns")).rows[0].ns, null);
  assert.deepEqual(await bindings(db), before);

  await db.exec(migration);
  await db.exec(migration);
  assert.deepEqual(await bindings(db), before);
  const {rows} = await db.query(`
    select to_regprocedure('public.is_admin()') is null as private_only,
      has_function_privilege('supabase_auth_admin','public.handle_new_user()','EXECUTE') as signup,
      has_function_privilege('service_role','public.handle_new_user()','EXECUTE') as server,
      has_function_privilege('existing_worker','public.handle_new_user()','EXECUTE') as worker,
      has_function_privilege('existing_worker','ahw_policy.is_admin()','EXECUTE') as worker_helper,
      not has_function_privilege('anon','public.handle_new_user()','EXECUTE') as no_anon,
      not has_function_privilege('authenticated','public.handle_new_user()','EXECUTE') as no_customer,
      (select count(*) from pg_proc where oid in
        ('public.handle_new_user()'::regprocedure,'ahw_policy.is_admin()'::regprocedure)
        and 'search_path=""'=any(proconfig))=2 as fixed_paths
  `);
  for (const [key,value] of Object.entries(rows[0])) assert.equal(value, true, key);

  await db.exec(`
    set role supabase_auth_admin;
    insert into auth.users values
      ('${customer}', 'buyer@example.test', '{"name":"Buyer","phone":"000","role":"admin"}'),
      ('${staff}', 'staff@example.test', '{}');
    reset role;
    update public.profiles set role='dealer' where id='${staff}';
    insert into public.orders(user_id) values ('${customer}'), ('${staff}');
    set role anon;
  `);
  const visible = async () => (await db.query(`
    select (select count(*)::int from public.watches) watches,
           (select count(*)::int from public.profiles) profiles,
           (select count(*)::int from public.orders) orders
  `)).rows[0];
  assert.deepEqual(await visible(), {watches:1, profiles:0, orders:0});
  await assert.rejects(db.query('select ahw_policy.is_admin()'), /permission denied for schema/);

  await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${customer}'`);
  assert.deepEqual(await visible(), {watches:1, profiles:1, orders:1});
  assert.deepEqual((await db.query('select name,phone,role from public.profiles')).rows,
    [{name:'Buyer', phone:'000', role:'customer'}]);
  await assert.rejects(db.query('select ahw_policy.is_admin()'), /permission denied for schema/);
  const clip = "insert into storage.objects values ('condition-videos','clips/" + customer + ".mp4')";
  await assert.rejects(db.query(clip), /row-level security/);
  await db.exec(`set request.jwt.claim.sub='${staff}'`);
  assert.deepEqual(await visible(), {watches:2, profiles:2, orders:2});
  await db.exec(clip);
  await db.exec(`insert into storage.objects values ('watch-images','fixture.webp')`);
  assert.equal((await db.query('select * from storage.objects')).rows.length,1);
  await db.exec(`set request.jwt.claim.sub='${customer}'`);
  assert.equal((await db.query('select * from storage.objects')).rows.length,0);
  await db.exec(`reset role; update public.profiles set role='admin' where id='${staff}';
                 set role authenticated; set request.jwt.claim.sub='${staff}'`);
  assert.deepEqual(await visible(), {watches:2, profiles:2, orders:2});
});

test('verified staff TOTP gates privileged RLS only, preserving ownership and worker access', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await setup(db);
  await db.exec(await sql('auth-function-access'));
  await db.exec(`
    create function auth.jwt() returns jsonb language sql stable as $$
      select nullif(current_setting('request.jwt.claims',true),'')::jsonb
    $$;
    create table auth.mfa_factors(user_id uuid, factor_type text, status text);
    alter table auth.mfa_factors enable row level security;
    alter role service_role bypassrls;
    grant usage on schema public to service_role;
    grant select on public.watches, public.orders, public.profiles to service_role;
    grant update on public.watches, public.profiles to authenticated;
    insert into auth.users values
      ('${customer}', 'buyer@example.test','{}'),
      ('${staff}', 'staff@example.test','{}');
    update public.profiles set role='dealer' where id='${staff}';
    insert into public.orders(user_id) values ('${customer}'), ('${staff}');
    insert into auth.mfa_factors values
      ('${customer}', 'totp', 'verified'), ('${staff}', 'totp', 'unverified'),
      ('${staff}', 'phone', 'verified');
  `);
  const migration = await sql('dealer-mfa');
  const rollback = migration.replace('restore_previous constant boolean := false;',
                                     'restore_previous constant boolean := true;');
  assert.notEqual(migration, rollback);
  const helper = async () => (await db.query(`
    select oid, proowner, proacl::text, proconfig, prosecdef, provolatile
    from pg_proc where oid='ahw_policy.is_admin()'::regprocedure
  `)).rows;
  const before = await helper();
  await db.exec(migration);
  await db.exec(migration);
  assert.deepEqual(await helper(), before);

  const access = async () => (await db.query(`
    select (select count(*)::int from public.watches) watches,
           (select count(*)::int from public.profiles) profiles,
           (select count(*)::int from public.orders) orders
  `)).rows[0];
  const elevated = {watches:2, profiles:2, orders:2};
  const own = {watches:1, profiles:1, orders:1};
  const setStaff = `set role authenticated; set request.jwt.claim.sub='${staff}'`;
  await db.exec(setStaff);
  assert.deepEqual(await access(), elevated); // Only the other account has verified TOTP.
  await db.exec(`set request.jwt.claims='{"aal":"aal1"}'`);
  assert.deepEqual(await access(), elevated);
  await db.exec(`reset role; insert into auth.mfa_factors values ('${staff}','totp','verified'); ${setStaff}`);
  assert.deepEqual(await access(), own);
  await db.exec(`set request.jwt.claims='{}'`);
  assert.deepEqual(await access(), own); // Missing assurance must fail closed for opted-in staff.
  assert.equal((await db.query("update public.watches set price=200 returning id")).rows.length,0);
  assert.equal((await db.query("update public.profiles set name='Fixture' returning id")).rows.length,1);
  const addClip = `insert into storage.objects values ('condition-videos','clips/${staff}.mp4')`;
  await assert.rejects(db.query(addClip), /row-level security/);

  await db.exec(`set request.jwt.claims='{"aal":"aal2"}'`);
  assert.deepEqual(await access(), elevated);
  await db.exec(addClip);
  assert.equal((await db.query("update public.watches set price=200 returning id")).rows.length,2);
  await db.exec(`set request.jwt.claim.sub='${customer}'`);
  assert.deepEqual(await access(), own); // AAL2 never promotes a customer.
  await db.exec(`reset role; set request.jwt.claim.sub=''; set request.jwt.claims='{}'; set role anon`);
  assert.deepEqual(await access(), {watches:1, profiles:0, orders:0});
  await db.exec('reset role; set role service_role');
  assert.deepEqual(await access(), elevated);

  await db.exec(`reset role; update public.profiles set role='admin' where id='${staff}'; ${setStaff}`);
  assert.deepEqual(await access(), own);
  await db.exec(`set request.jwt.claims='{"aal":"aal2"}'`);
  assert.deepEqual(await access(), elevated);
  await db.exec(`set request.jwt.claims='{"aal":"aal1"}'; reset role`);
  await db.exec(rollback);
  await db.exec(setStaff);
  assert.deepEqual(await access(), elevated);
  await db.exec('reset role');
  assert.deepEqual(await helper(), before);
  await db.exec(migration);
  await db.exec(setStaff);
  assert.deepEqual(await access(), own);
  await db.exec(`reset role; delete from auth.mfa_factors where user_id='${staff}'; ${setStaff}`);
  assert.deepEqual(await access(), elevated);
});
