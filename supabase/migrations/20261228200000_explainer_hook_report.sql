alter table public.explainer_exports add column if not exists hook_report jsonb;
--> statement-breakpoint
-- Table SELECT already uses owner-scoped RLS. Only the worker's service role can write reports.
revoke insert (hook_report), update (hook_report) on public.explainer_exports from anon, authenticated;
--> statement-breakpoint
notify pgrst, 'reload schema';
