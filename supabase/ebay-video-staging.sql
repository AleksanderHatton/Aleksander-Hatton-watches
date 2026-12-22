-- Separate temporary eBay copies from customer-visible condition reports.
-- Reads remain admin-only. Only the service worker can delete temporary files.
drop policy if exists ebay_video_stage_insert on storage.objects;
create policy ebay_video_stage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'condition-videos'
    and (select public.is_admin())
    and name ~ '^ebay-hd/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[1-9][0-9]{0,8}-[0-2]\.mp4$'
  );
