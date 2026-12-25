alter table public.explainer_exports
  add column story_draft jsonb,
  add column continuous_narration boolean not null default false;

grant insert (story_draft) on public.explainer_exports to authenticated;

-- Existing jobs retain their playback and resume policy.
alter table public.explainer_exports alter column continuous_narration set default true;
