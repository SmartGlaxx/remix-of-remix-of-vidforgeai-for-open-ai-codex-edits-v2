alter table public.explainer_exports
  add column presenter_mode text check (presenter_mode in ('voice_only','illustrated_host','animated_presenter')),
  add column presenter_reference text,
  add constraint presenter_reference_owned check (presenter_mode is distinct from 'animated_presenter' or
   (presenter_reference is not null and split_part(presenter_reference,'/',1)=owner_id::text));
grant insert(presenter_mode,presenter_reference) on public.explainer_exports to authenticated;
