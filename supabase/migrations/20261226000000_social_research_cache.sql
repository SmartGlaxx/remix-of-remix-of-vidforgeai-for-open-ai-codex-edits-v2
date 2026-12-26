create table public.social_research_cache (
  kind text not null check (kind in ('youtube', 'web')),
  normalized_query text not null check (length(normalized_query) between 1 and 300),
  recency text not null,
  payload jsonb,
  fetched_at timestamptz,
  expires_at timestamptz not null default '-infinity',
  lease_id uuid,
  lease_until timestamptz,
  primary key (kind, normalized_query, recency)
);

create index social_research_cache_expiry on public.social_research_cache (expires_at);

alter table public.social_research_cache enable row level security;
revoke all on public.social_research_cache from public, anon, authenticated;
grant select, insert, update, delete on public.social_research_cache to service_role;

-- One worker pays for a cache miss. Other requests reuse its result or wait
-- briefly. The lease expires if the edge function is interrupted.
create function public.claim_social_research(
  p_kind text, p_query text, p_recency text, p_lease_id uuid, p_force boolean
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  entry public.social_research_cache%rowtype;
begin
  delete from public.social_research_cache c where c.ctid in (
    select expired.ctid from public.social_research_cache expired
    where expired.expires_at < now() - interval '2 days'
      and (expired.lease_until is null or expired.lease_until < now())
    order by expired.expires_at limit 20 for update skip locked
  );
  insert into public.social_research_cache(kind, normalized_query, recency)
    values (p_kind, p_query, p_recency) on conflict do nothing;
  select * into entry from public.social_research_cache
    where kind = p_kind and normalized_query = p_query and recency = p_recency
    for update;
  -- Even an explicit refresh shares a 30-minute cooldown per cache key.
  if entry.expires_at > now() and entry.payload is not null
    and (not p_force or entry.fetched_at > now() - interval '30 minutes') then
    return jsonb_build_object('payload', entry.payload, 'fetched_at', entry.fetched_at);
  end if;
  if entry.lease_until > now() then
    return jsonb_build_object('pending', true);
  end if;
  update public.social_research_cache
    set lease_id = p_lease_id, lease_until = now() + interval '65 seconds'
    where kind = p_kind and normalized_query = p_query and recency = p_recency;
  return jsonb_build_object('claimed', true);
end;
$$;

revoke all on function public.claim_social_research(text, text, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.claim_social_research(text, text, text, uuid, boolean) to service_role;
