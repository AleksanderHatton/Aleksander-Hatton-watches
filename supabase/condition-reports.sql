-- The catalogue can only read a deliberately filtered projection via the site API.
-- Never put condition clips in watch-images or their paths in public.watches.
create table if not exists public.watch_condition_reports (
  watch_id uuid primary key references public.watches(id) on delete cascade,
  details jsonb not null default '{}'::jsonb check(jsonb_typeof(details) = 'object'),
  video_path text unique check(video_path ~ '^clips/[a-f0-9-]{36}\.(mp4|webm|mov)$')
);
create table if not exists public.condition_report_requests (
  id uuid primary key default gen_random_uuid(),
  watch_id uuid not null references public.watches(id) on delete cascade,
  email text not null check(length(email) between 4 and 319),
  ticket_hash text not null unique check(ticket_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);
create index if not exists condition_requests_by_watch on public.condition_report_requests(watch_id);
create index if not exists condition_requests_by_date on public.condition_report_requests(created_at desc);
alter table public.watch_condition_reports enable row level security;
alter table public.condition_report_requests enable row level security;
revoke all on public.watch_condition_reports, public.condition_report_requests from public, anon, authenticated;
grant select, insert, update, delete on public.watch_condition_reports to service_role;
grant select, insert on public.condition_report_requests to service_role;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('condition-videos','condition-videos',false,52428800,array['video/mp4','video/webm','video/quicktime'])
on conflict(id) do nothing;
do $$ begin
  if exists (select from storage.buckets where id='condition-videos' and public) then
    raise exception 'Condition videos need a private bucket';
  end if;
end $$;
drop policy if exists condition_video_admin_insert on storage.objects;
create policy condition_video_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id='condition-videos' and (select public.is_admin())
    and name ~ '^clips/[a-f0-9-]{36}\.(mp4|webm|mov)$');
drop policy if exists condition_video_admin_read on storage.objects;
create policy condition_video_admin_read on storage.objects for select to authenticated
  using (bucket_id='condition-videos' and (select public.is_admin()));

-- Keep both writes in one transaction. An edit never changes the stock ID or
-- bypasses the checkout and eBay triggers. The caller validates all report fields.
create or replace function public.save_watch_with_report(
  p_id uuid, p_stock jsonb, p_details jsonb, p_video text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  w public.watches;
  saved public.watches;
  report public.watch_condition_reports;
  old_video text;
begin
  w := jsonb_populate_record(null::public.watches,p_stock);
  if p_id is null then
    insert into public.watches(brand,model,reference,year,condition,box,papers,price,image,images,status,
      description,movement,case_size,dial_colour,material,service_notes,warranty_notes,mpn,gtin)
    values(w.brand,w.model,w.reference,w.year,w.condition,w.box,w.papers,w.price,w.image,w.images,w.status,
      w.description,w.movement,w.case_size,w.dial_colour,w.material,w.service_notes,w.warranty_notes,w.mpn,w.gtin)
    returning * into saved;
  else
    update public.watches set brand=w.brand,model=w.model,reference=w.reference,year=w.year,
      condition=w.condition,box=w.box,papers=w.papers,price=w.price,image=w.image,images=w.images,
      status=w.status,description=w.description,movement=w.movement,case_size=w.case_size,
      dial_colour=w.dial_colour,material=w.material,service_notes=w.service_notes,
      warranty_notes=w.warranty_notes,mpn=w.mpn,gtin=w.gtin
    where id=p_id returning * into saved;
    if not found then raise exception 'Unknown watch'; end if;
  end if;
  select * into report from public.watch_condition_reports where watch_id=saved.id;
  old_video := report.video_path;
  if p_details is not null then
    insert into public.watch_condition_reports(watch_id,details,video_path) values(saved.id,p_details,p_video)
    on conflict(watch_id) do update set details=excluded.details,video_path=excluded.video_path
    returning * into report;
  end if;
  return to_jsonb(saved) || jsonb_build_object('watch_condition_reports',to_jsonb(report),
    'removed_video',case when old_video is distinct from report.video_path then old_video end);
end $$;
revoke all on function public.save_watch_with_report(uuid,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.save_watch_with_report(uuid,jsonb,jsonb,text) to service_role;
notify pgrst, 'reload schema';
