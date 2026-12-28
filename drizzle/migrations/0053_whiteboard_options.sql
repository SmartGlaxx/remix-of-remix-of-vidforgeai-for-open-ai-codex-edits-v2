alter table public.explainer_exports add column if not exists whiteboard_options jsonb;
--> statement-breakpoint
grant insert (whiteboard_options) on public.explainer_exports to authenticated;
--> statement-breakpoint
drop policy if exists "Owners upload whiteboard motion clips" on storage.objects;
--> statement-breakpoint
create policy "Owners upload whiteboard motion clips" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'film-media'
    and name ~ ('^' || (select auth.uid())::text || '/whiteboard-motion/[0-9a-f-]{36}\.mp4$')
  );
