alter table public.explainer_exports
  add column voice text not null default 'af_heart'
  check (voice in ('af_heart','af_bella','am_adam','bf_emma','bm_george'));
grant insert(voice) on public.explainer_exports to authenticated;
