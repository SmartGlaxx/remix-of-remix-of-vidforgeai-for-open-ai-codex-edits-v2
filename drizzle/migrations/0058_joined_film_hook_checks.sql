create table if not exists public.joined_film_hook_checks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  stitch_id text not null unique check (char_length(stitch_id) between 1 and 200),
  hook jsonb not null,
  words jsonb not null,
  clip_words jsonb not null,
  state text not null default 'pending' check (state in ('pending','done','unavailable','failed')),
  film_url text,
  report jsonb,
  review_started boolean not null default false,
  lease uuid,
  lease_until timestamptz,
  next_poll_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
--> statement-breakpoint
alter table public.joined_film_hook_checks enable row level security;
revoke all on public.joined_film_hook_checks from public, anon, authenticated;
grant select, insert, update, delete on public.joined_film_hook_checks to service_role;
create index if not exists joined_film_hook_checks_pending on public.joined_film_hook_checks (next_poll_at) where state = 'pending';
--> statement-breakpoint
create or replace function public.claim_joined_film_hook_check(p_token uuid)
returns table(id uuid, owner_id uuid, hook jsonb, words jsonb, clip_words jsonb)
language sql security invoker set search_path = '' as $$
  update public.joined_film_hook_checks j
  set lease = p_token, lease_until = now() + interval '10 minutes'
  where j.id = (
    select q.id from public.joined_film_hook_checks q
    where q.state = 'pending' and q.next_poll_at <= now() and (q.lease_until is null or q.lease_until < now())
    order by q.next_poll_at, q.id for update skip locked limit 1
  )
  returning j.id, j.owner_id, j.hook, j.words, j.clip_words;
$$;
--> statement-breakpoint
revoke execute on function public.claim_joined_film_hook_check(uuid) from public, anon, authenticated;
grant execute on function public.claim_joined_film_hook_check(uuid) to service_role;
notify pgrst, 'reload schema';
