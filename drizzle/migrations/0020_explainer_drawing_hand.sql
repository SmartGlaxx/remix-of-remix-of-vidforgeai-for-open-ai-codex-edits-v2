alter table public.explainer_exports
  add column drawing_hand text not null default 'white'
  check (drawing_hand in ('white','brown','black'));
grant insert (drawing_hand) on public.explainer_exports to authenticated;
