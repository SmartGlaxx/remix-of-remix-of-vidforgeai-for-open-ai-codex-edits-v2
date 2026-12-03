alter table public.explainer_exports
  add column if not exists edit_request jsonb,
  add column if not exists music_path text,
  add column if not exists output_history jsonb not null default '[]'::jsonb;

-- The browser may upload only its own music under an existing export folder.
create policy "Owners upload explainer music" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'film-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}/music-[0-9a-f-]{36}\.(mp3|wav|m4a)$')
    and exists (
      select 1 from public.explainer_exports e
      where e.id::text = (storage.foldername(name))[2] and e.owner_id = (select auth.uid())
    )
  );

update storage.buckets set allowed_mime_types = array(select distinct mime from unnest(allowed_mime_types || array['audio/mpeg','audio/mp4','audio/wav']) mime) where id = 'film-media' and allowed_mime_types is not null;
