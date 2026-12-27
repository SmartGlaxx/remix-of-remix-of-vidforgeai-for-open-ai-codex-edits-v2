-- Existing presets remain inside the supported whole-second planning range.
alter table public.explainer_exports
  drop constraint explainer_exports_seconds_check,
  add constraint explainer_exports_seconds_check check (seconds between 30 and 1800);
