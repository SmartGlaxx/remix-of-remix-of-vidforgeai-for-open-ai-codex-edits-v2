alter table public.explainer_exports
  add column if not exists whiteboard_style text not null default 'classic-clipart',
  add column if not exists whiteboard_transition text;
--> statement-breakpoint

-- Older exports keep their saved transition rules when resumed.
alter table public.explainer_exports alter column whiteboard_transition set default 'auto';
--> statement-breakpoint
grant insert (whiteboard_style, whiteboard_transition) on public.explainer_exports to authenticated;
