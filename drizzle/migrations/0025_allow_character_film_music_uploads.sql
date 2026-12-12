CREATE POLICY "Owners upload character film music"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'film-media'
  AND (storage.foldername(name))[1] = (select auth.uid())::text
  AND name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}/music-[0-9a-f-]{36}\.(mp3|wav|m4a)$')
  AND EXISTS (
    SELECT 1
    FROM public.character_films f
    WHERE f.id::text = (storage.foldername(name))[2]
      AND f.owner_id = (select auth.uid())
  )
);