-- Apply once as a single migration after the watches schema.
-- Keep numbers outside public watch rows so allocating them cannot touch
-- listing timestamps or enqueue eBay revisions. Only the site backend reads
-- the mapping. It returns the number alongside each visible watch.
create schema if not exists ahw_inventory;
revoke all on schema ahw_inventory from public, anon, authenticated, service_role;

create table if not exists ahw_inventory.counter (
  singleton boolean primary key default true check (singleton),
  last_number integer not null default 0 check (last_number between 0 and 99999)
);
revoke all on ahw_inventory.counter from public, anon, authenticated, service_role;
insert into ahw_inventory.counter default values on conflict do nothing;

create table if not exists public.watch_stock_numbers (
  watch_id uuid primary key references public.watches(id) on delete cascade,
  stock_number text not null unique check (stock_number ~ '^AH[0-9]{5}$' and stock_number <> 'AH00000')
);
alter table public.watch_stock_numbers enable row level security;
revoke all on public.watch_stock_numbers from public, anon, authenticated, service_role;
grant select on public.watch_stock_numbers to service_role;
drop policy if exists stock_number_backend_read on public.watch_stock_numbers;
create policy stock_number_backend_read on public.watch_stock_numbers for select to service_role using (true);

-- The counter row serialises concurrent allocations and rolls back with a
-- failed listing. Deleting a watch never rewinds the counter.
create or replace function ahw_inventory.allocate(watch uuid)
returns void language plpgsql set search_path = '' as $$
declare
  n integer;
begin
  if exists (select from public.watch_stock_numbers where watch_id = watch) then return; end if;
  update ahw_inventory.counter set last_number = last_number + 1
    where singleton and last_number < 99999 returning last_number into n;
  if not found then raise exception 'AH stock number range exhausted'; end if;
  insert into public.watch_stock_numbers(watch_id, stock_number)
    values (watch, 'AH' || lpad(n::text, 5, '0'));
end;
$$;
revoke all on function ahw_inventory.allocate(uuid) from public, anon, authenticated, service_role;

create or replace function ahw_inventory.on_stock_entry()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or (old.status = 'Sold' and new.status <> 'Sold') then
    perform ahw_inventory.allocate(new.id);
  end if;
  return new;
end;
$$;
revoke all on function ahw_inventory.on_stock_entry() from public, anon, authenticated, service_role;

drop trigger if exists watch_stock_entry on public.watches;
create trigger watch_stock_entry after insert or update of status on public.watches
  for each row execute function ahw_inventory.on_stock_entry();

-- Exclude only the previously withdrawn historical sales. If one returns
-- to stock, it receives its number at that point and keeps it thereafter.
do $$
declare
  item record;
begin
  for item in
    select id from public.watches
    where status <> 'Sold' or id not in (
      '2db122a3-37e4-47a1-a2da-489f0d3dc694',
      '62e7e24c-000e-4cc9-842c-5c26e07b6ede',
      'fa2141e8-98af-4424-ae67-518c78e4f404',
      'be8eca85-d6ab-4bc7-9912-d74bf5805b9f',
      '6039aab2-ae13-43b4-a2a5-a33915707f1d',
      'cbd5885d-ff26-4d8d-b65d-f78cef3ef7a0',
      'f68d6fe4-6dd9-4d0d-9066-e59207df3c6f',
      '0667e88e-6d60-42ff-bacd-1b40074756ff',
      '5ea8b61d-967e-49e0-8f96-5eb21165ee39',
      '3f298217-07cd-4e14-ad4f-d03168a0c786',
      'a4f1da88-e253-46ff-a66a-88d01fd40e49',
      'ab6c646a-24dd-4be5-89eb-6432e167f9e4'
    )
    order by created_at, id
  loop
    perform ahw_inventory.allocate(item.id);
  end loop;
end;
$$;
notify pgrst, 'reload schema';
