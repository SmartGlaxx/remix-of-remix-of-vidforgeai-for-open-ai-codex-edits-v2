alter table public.explainer_exports drop constraint if exists explainer_exports_voice_check;
alter table public.explainer_exports add constraint explainer_exports_voice_check
  check (voice in ('stock_ava_en_us','stock_dorit_en_us','af_heart','af_bella','am_adam','bf_emma','bm_george'));
alter table public.explainer_exports alter column voice set default 'stock_ava_en_us';