alter table public.explainer_exports
  add column data_look text check (data_look is null or char_length(data_look) between 1 and 40);
grant insert (data_look) on public.explainer_exports to authenticated;
notify pgrst, 'reload schema';