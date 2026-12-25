alter table public.explainer_exports add column if not exists assembly_retries integer;

-- One finished item is merged into its own scene. The rest of the list is never rewritten,
-- and only the worker holding the lease may write.
create or replace function public.save_explainer_scene(
  p_id uuid, p_token uuid, p_index integer, p_patch jsonb,
  p_progress text default null, p_operation text default null, p_set_operation boolean default false
) returns boolean
language sql security invoker set search_path = public as $$
  with saved as (
    update explainer_exports set
      scenes = jsonb_set(scenes, array[p_index::text], coalesce(scenes -> p_index, '{}'::jsonb) || p_patch),
      progress = coalesce(p_progress, progress),
      operation = case when p_set_operation then p_operation else operation end,
      lease_until = now() + interval '5 minutes'
    where id = p_id and lease = p_token
      and jsonb_typeof(p_patch) = 'object' and jsonb_typeof(scenes) = 'array'
      and p_index >= 0 and p_index < jsonb_array_length(scenes)
    returning 1
  ) select exists(select 1 from saved)
$$;
revoke all on function public.save_explainer_scene(uuid, uuid, integer, jsonb, text, text, boolean) from public, anon, authenticated;
grant execute on function public.save_explainer_scene(uuid, uuid, integer, jsonb, text, text, boolean) to service_role;