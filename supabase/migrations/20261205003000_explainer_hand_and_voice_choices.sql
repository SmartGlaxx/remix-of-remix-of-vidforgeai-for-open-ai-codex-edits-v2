alter table public.explainer_exports
  drop constraint if exists explainer_exports_drawing_hand_check,
  add constraint explainer_exports_drawing_hand_check
    check (drawing_hand in ('white','light','brown','deep','black'));

alter table public.explainer_exports
  drop constraint if exists explainer_exports_voice_check,
  add constraint explainer_exports_voice_check
    check (voice ~ '^stock_[a-z0-9_]{1,80}$' or voice in ('af_heart','af_bella','am_adam','bf_emma','bm_george'));
