-- Ensures the custom-duration range is live; safe to run after 0051.
alter table public.explainer_exports
  drop constraint if exists explainer_exports_seconds_check;
alter table public.explainer_exports
  add constraint explainer_exports_seconds_check check (seconds between 30 and 1800);