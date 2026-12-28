drop policy if exists "Owners upload whiteboard motion clips" on storage.objects;

create policy "Owners upload whiteboard motion clips" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'film-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ ('^' || (select auth.uid())::text || '/whiteboard-motion/[0-9a-f-]{36}\.mp4$')
  );
