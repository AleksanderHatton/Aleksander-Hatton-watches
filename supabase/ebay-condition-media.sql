-- Additive upgrade. No changes to stock quantities, prices, links or RLS.
begin;
alter table public.ebay_listings
  add column if not exists media_report_hash text not null default '',
  add column if not exists media_report_error text not null default '',
  add column if not exists media_report_retry timestamptz,
  add column if not exists media_video jsonb not null default '{}'::jsonb check (jsonb_typeof(media_video) = 'object'),
  add column if not exists media_lock_token uuid,
  add column if not exists media_lock_until timestamptz;
-- ebay_listings already has service-role-only RLS/grants. Keep new data private.
notify pgrst, 'reload schema';
commit;
