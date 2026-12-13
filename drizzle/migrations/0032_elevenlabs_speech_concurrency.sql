create table public.elevenlabs_speech_slots (
  slot smallint primary key check (slot in (0, 1)),
  lease_token uuid,
  lease_until timestamptz,
  check ((lease_token is null) = (lease_until is null))
);
grant all on public.elevenlabs_speech_slots to service_role;
alter table public.elevenlabs_speech_slots enable row level security;
revoke all on public.elevenlabs_speech_slots from anon, authenticated;
insert into public.elevenlabs_speech_slots (slot) values (0), (1);

create or replace function public.claim_elevenlabs_speech_slot(p_token uuid)
returns smallint
language plpgsql
security definer
set search_path = public
as $$
declare claimed_slot smallint;
begin
  if p_token is null then return null; end if;
  update public.elevenlabs_speech_slots
    set lease_token = p_token, lease_until = now() + interval '90 seconds'
    where slot = (
      select slot from public.elevenlabs_speech_slots
      where lease_until is null or lease_until <= now()
      order by slot
      for update skip locked
      limit 1
    )
    returning slot into claimed_slot;
  return claimed_slot;
end;
$$;
revoke all on function public.claim_elevenlabs_speech_slot(uuid) from public, anon, authenticated;
grant execute on function public.claim_elevenlabs_speech_slot(uuid) to service_role;

create or replace function public.release_elevenlabs_speech_slot(p_slot smallint, p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare released boolean;
begin
  update public.elevenlabs_speech_slots
    set lease_token = null, lease_until = null
    where slot = p_slot and lease_token = p_token
    returning true into released;
  return coalesce(released, false);
end;
$$;
revoke all on function public.release_elevenlabs_speech_slot(smallint, uuid) from public, anon, authenticated;
grant execute on function public.release_elevenlabs_speech_slot(smallint, uuid) to service_role;