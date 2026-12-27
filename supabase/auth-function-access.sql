-- Apply last, after the original schema and Storage policies. Keep ahw_policy
-- out of the Data API exposed schemas. Future policy DDL must qualify
-- ahw_policy.is_admin(). Do not replay old scripts that create or call
-- public.is_admin() after this migration.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;

do $access$
declare
  signup oid := 'public.handle_new_user()'::regprocedure;
  helper oid := to_regprocedure('public.is_admin()');
  private_helper oid := to_regprocedure('ahw_policy.is_admin()');
begin
  if helper is not null and to_regnamespace('ahw_policy') is not null then
    raise exception 'Unexpected ahw_policy schema alongside public.is_admin(). Review before moving.';
  end if;
  if helper is null and private_helper is null then
    raise exception 'Missing is_admin() policy helper';
  end if;
  helper := coalesce(helper, private_helper);

  -- These functions already qualify public.profiles and auth.uid(). Preserve
  -- their bodies, owners and SECURITY DEFINER semantics, including the
  -- profiles policy's non-recursive role lookup.
  if not exists (
    select from pg_proc p join pg_trigger t on t.tgfoid = p.oid
    where p.oid = signup and p.prosecdef and p.prorettype = 'trigger'::regtype
      and t.tgrelid = 'auth.users'::regclass and t.tgname = 'on_auth_user_created'
      and t.tgenabled in ('O','A') and t.tgtype = 5 -- AFTER INSERT, FOR EACH ROW
  ) or not exists (
    select from pg_proc where oid = helper and prosecdef and prorettype = 'boolean'::regtype
  ) then
    raise exception 'Unexpected signup trigger or policy function configuration';
  end if;

  -- Policies bind to the function OID. Textual calls in other routine bodies
  -- would need a separate migration before this move.
  if exists (
    select from pg_proc where pronamespace in ('public'::regnamespace,
      to_regnamespace('ahw_social'), to_regnamespace('ahw_inventory'))
      and prosrc ~* '\mis_admin\s*\('
  ) then
    raise exception 'Review named is_admin() calls before moving the policy helper';
  end if;

  if private_helper is null then
    create schema ahw_policy;
    alter function public.is_admin() set schema ahw_policy;
  end if;
  if to_regprocedure('ahw_policy.is_admin()') is distinct from helper then
    raise exception 'Policy function identity changed';
  end if;

  -- Existing policies can execute the stored OID without granting access to
  -- look up the function by name. Keep this schema dedicated to this helper.
  revoke all on schema ahw_policy from public, anon, authenticated;
  alter function ahw_policy.is_admin() set search_path = '';
  grant execute on function ahw_policy.is_admin() to anon, authenticated, service_role;
  revoke execute on function ahw_policy.is_admin() from public;

  alter function public.handle_new_user() set search_path = '';
  grant execute on function public.handle_new_user() to supabase_auth_admin, service_role;
  revoke execute on function public.handle_new_user() from public, anon, authenticated;

  if exists (
    select from pg_roles where rolname in ('anon', 'authenticated')
      and (has_function_privilege(oid, signup, 'EXECUTE')
        or has_schema_privilege(oid, 'ahw_policy', 'USAGE')
        or not has_function_privilege(oid, helper, 'EXECUTE'))
  ) then
    raise exception 'Unexpected inherited privileges on auth functions';
  end if;
end
$access$;

notify pgrst, 'reload schema';
commit;
