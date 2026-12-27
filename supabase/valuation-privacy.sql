-- Customer history uses the API. Keep the staff notes and storage paths
-- available only to the trusted server, even for the owner of a valuation.
-- The existing per-row access policies still apply to these summary columns.
revoke select on table public.valuations from anon, authenticated;
grant select (id, user_id, email, brand, model, reference, asking_price, status, created_at)
  on table public.valuations to authenticated;
