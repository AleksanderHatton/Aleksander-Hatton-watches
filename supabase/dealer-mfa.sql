-- Apply after auth-function-access.sql and the staff sign-in challenge UI.
-- To roll back this change only, run this file with restore_previous = true.
-- Neither direction updates users, factors, grants, tables or policy objects.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;

do $migration$
declare
  restore_previous constant boolean := false;
  helper oid := 'ahw_policy.is_admin()'::regprocedure;
  prior_body constant text := $old$
    select exists (
      select 1 from public.profiles
      where id = auth.uid() and role in ('admin', 'dealer')
    );
  $old$;
  guarded_body constant text := $new$
    select exists (
      select 1 from public.profiles as profile
      where profile.id = auth.uid()
        and profile.role in ('admin', 'dealer')
        and (
          auth.jwt() ->> 'aal' = 'aal2'
          or not exists (
            select 1 from auth.mfa_factors as factor
            where factor.user_id = profile.id
              and factor.factor_type = 'totp'
              and factor.status = 'verified'
          )
        )
    );
  $new$;
  current_body text;
  owner_id oid;
begin
  -- Avoid replacing an unrelated or subsequently changed authorisation rule.
  select p.prosrc, p.proowner into current_body, owner_id
    from pg_proc p
    where p.oid = helper and p.prosecdef and p.provolatile = 's'
      and p.prorettype = 'boolean'::regtype;
  if not found or regexp_replace(current_body, '\s+', '', 'g') not in (
      regexp_replace(prior_body, '\s+', '', 'g'),
      regexp_replace(guarded_body, '\s+', '', 'g')
    ) then
    raise exception 'Review the existing admin policy helper before changing it';
  end if;

  -- A definer restricted by Auth RLS could mistake hidden factors for no MFA.
  -- Abort instead of changing access to any Auth objects.
  if not restore_previous and not (
    exists (select from pg_roles where oid = owner_id and (rolbypassrls or rolsuper))
    and has_schema_privilege(owner_id, 'auth', 'USAGE')
    and has_function_privilege(owner_id, 'auth.jwt()', 'EXECUTE')
    and has_column_privilege(owner_id, 'auth.mfa_factors', 'user_id', 'SELECT')
    and has_column_privilege(owner_id, 'auth.mfa_factors', 'factor_type', 'SELECT')
    and has_column_privilege(owner_id, 'auth.mfa_factors', 'status', 'SELECT')
  ) then
    raise exception 'Admin policy helper owner cannot check verified factors';
  end if;

  -- Both possible bodies are fixed above. Preserve the OID and existing ACLs.
  execute format(
    'create or replace function ahw_policy.is_admin() returns boolean
     language sql stable security definer set search_path = %L as %L',
    '', case when restore_previous then prior_body else guarded_body end
  );
end
$migration$;
commit;
