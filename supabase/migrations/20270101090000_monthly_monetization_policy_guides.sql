create table public.monetization_policy_guides (
  platform text primary key,
  source_hash text not null,
  confirmed_at timestamptz not null,
  disqualifiers jsonb not null,
  steps jsonb not null,
  check (jsonb_typeof(disqualifiers) = 'array' and jsonb_typeof(steps) = 'array')
);
alter table public.monetization_policy_guides enable row level security;
revoke all on table public.monetization_policy_guides from anon, authenticated;
grant select, insert, update on table public.monetization_policy_guides to service_role;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Cron runs as the migration owner. The request is disabled until Vault is configured.
create function public.queue_monetization_policy_refresh(target text)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  endpoint text;
  secret text;
begin
  if to_regclass('vault.decrypted_secrets') is null then
    return null;
  end if;
  select decrypted_secret into endpoint from vault.decrypted_secrets where name = 'monetization_policy_refresh_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'monetization_policy_refresh_secret';
  if endpoint is null or btrim(secret) is null or btrim(secret) = '' then
    return null;
  end if;
  return net.http_post(
    url := endpoint,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    body := jsonb_build_object('platform', target),
    timeout_milliseconds := 55000
  );
end;
$$;
revoke all on function public.queue_monetization_policy_refresh(text) from public, anon, authenticated;

-- Stagger each platform so failures are isolated and provider calls do not spike.
do $$
declare
  target text;
  position integer := 0;
begin
  foreach target in array array['youtube', 'youtube_shorts', 'tiktok', 'instagram', 'facebook', 'x', 'snapchat', 'linkedin', 'twitch', 'pinterest']
  loop
    perform cron.schedule(
      'monetization-policy-' || target,
      format('%s %s 1 * *', position % 6 * 10, 8 + position / 6),
      format('select public.queue_monetization_policy_refresh(%L);', target)
    );
    position := position + 1;
  end loop;
end;
$$;
