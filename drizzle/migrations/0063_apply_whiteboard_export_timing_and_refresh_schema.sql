alter table public.explainer_exports add column if not exists whiteboard_export_timing jsonb;
comment on column public.explainer_exports.whiteboard_export_timing is 'Measured Whiteboard scene timings and final video duration, written by the export worker.';
notify pgrst, 'reload schema';