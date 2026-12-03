alter table public.explainer_exports
 add column if not exists prompt text,
 add column if not exists music_config jsonb not null default '{"enabled":false}',
 add column if not exists music_brief text,
 add column if not exists music_url text,
 add column if not exists music_job_id text,
 add column if not exists music_attempted boolean not null default false,
 add column if not exists music_note text;
grant insert (prompt,music_config) on public.explainer_exports to authenticated;
notify pgrst, 'reload schema';