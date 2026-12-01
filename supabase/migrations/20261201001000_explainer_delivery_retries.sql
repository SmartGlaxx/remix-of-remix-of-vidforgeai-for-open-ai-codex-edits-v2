alter table public.explainer_exports
  add column if not exists assembly_retries smallint not null default 0
  check (assembly_retries between 0 and 2);
