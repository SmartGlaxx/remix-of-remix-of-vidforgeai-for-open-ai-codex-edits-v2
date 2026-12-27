alter table public.explainer_exports
  add column if not exists whiteboard_motion jsonb
  check (whiteboard_motion is null or jsonb_typeof(whiteboard_motion) = 'object');
--> statement-breakpoint
grant insert (whiteboard_motion) on public.explainer_exports to authenticated;
