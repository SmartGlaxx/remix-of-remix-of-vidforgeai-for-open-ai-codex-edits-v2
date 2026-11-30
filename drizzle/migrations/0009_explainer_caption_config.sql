alter table public.explainer_exports add column caption_config jsonb;
grant insert(caption_config) on public.explainer_exports to authenticated;
