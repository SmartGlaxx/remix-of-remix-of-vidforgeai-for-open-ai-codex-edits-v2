alter table public.explainer_exports
  add column pacing text not null default 'adaptive'
  check (pacing in ('adaptive','very_fast','fast','balanced','relaxed','cinematic'));
grant insert (pacing) on public.explainer_exports to authenticated;
