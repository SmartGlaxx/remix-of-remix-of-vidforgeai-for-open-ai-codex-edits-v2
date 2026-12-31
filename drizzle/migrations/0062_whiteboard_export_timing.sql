alter table public.explainer_exports add column if not exists whiteboard_export_timing jsonb;
notify pgrst, 'reload schema';
