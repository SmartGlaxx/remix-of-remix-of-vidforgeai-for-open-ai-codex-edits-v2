create policy "Owners upload explainer picture references" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'film-media'
    and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/ref-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(png|jpg|jpeg|webp)$')
    and exists (
      select 1 from public.explainer_exports e
      where e.id::text = (storage.foldername(name))[2] and e.owner_id = (select auth.uid())
    )
  );

update storage.buckets
set allowed_mime_types = array(select distinct mime from unnest(allowed_mime_types || array['image/png','image/jpeg','image/webp']) mime)
where id = 'film-media' and allowed_mime_types is not null;
