drop function public.release_elevenlabs_speech_slot(smallint, uuid);
create function public.release_elevenlabs_speech_slot(p_slot integer, p_token uuid)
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
revoke all on function public.release_elevenlabs_speech_slot(integer, uuid) from public, anon, authenticated;
grant execute on function public.release_elevenlabs_speech_slot(integer, uuid) to service_role;