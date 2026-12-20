alter table public.explainer_exports
  add column watermark_config jsonb
    check (watermark_config is null or (jsonb_typeof(watermark_config) = 'object' and octet_length(watermark_config::text) <= 2048)),
  add column export_resolution text check (export_resolution in ('720p','4k'));
grant insert (watermark_config, export_resolution) on public.explainer_exports to authenticated;

create policy "Owners upload PNG watermark logos" on storage.objects for insert to authenticated
with check (
  bucket_id = 'film-media'
  and name ~ '^[0-9a-f-]{36}/watermark-[0-9a-f-]{36}\.png$'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
update storage.buckets set allowed_mime_types = array(
  select distinct mime from unnest(allowed_mime_types || array['image/png']) as mime
) where id = 'film-media' and allowed_mime_types is not null;
notify pgrst, 'reload schema';
