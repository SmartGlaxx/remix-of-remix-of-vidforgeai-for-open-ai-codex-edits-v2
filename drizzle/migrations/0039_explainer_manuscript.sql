-- Reviewable plans may be supplied at creation. Render receipts, provider URLs,
-- leases and completion state remain writable only by the server.
create function public.validate_explainer_manuscript() returns trigger
language plpgsql set search_path = '' as $$
declare
  scene jsonb;
  expected_count integer := case when new.format = 'data' and new.seconds = 30 then 4 else (new.seconds + 9) / 10 end;
begin
  if jsonb_typeof(new.scenes) is distinct from 'array' then
    raise exception 'Expected an array of manuscript scenes' using errcode = '23514';
  end if;
  if new.music_brief is not null and char_length(new.music_brief) > 1200 then
    raise exception 'Manuscript music brief exceeds 1200 characters' using errcode = '23514';
  end if;
  if new.scenes = '[]'::jsonb then return new; end if;
  if jsonb_array_length(new.scenes) <> expected_count or octet_length(new.scenes::text) > 3000000 then
    raise exception 'Manuscript scene count or size does not match the export' using errcode = '23514';
  end if;

  for scene in select value from jsonb_array_elements(new.scenes) loop
    if jsonb_typeof(scene) is distinct from 'object' then
      raise exception 'Invalid manuscript scene' using errcode = '23514';
    end if;
    if scene - array['line','label','prompt','endPrompt','transitionText','production','direction',
        'boardCues','boardTransition','typography','technical','depth','map','visual_mode',
        'reprise_reason','dataBeat','chart','diagram'] <> '{}'::jsonb
      or jsonb_typeof(scene->'line') is distinct from 'string'
      or char_length(scene->>'line') > 1000
      or (btrim(scene->>'line') = '' and scene#>>'{direction,sound}' is distinct from 'silence')
      or jsonb_typeof(scene->'prompt') is distinct from 'string'
      or char_length(btrim(scene->>'prompt')) not between 1 and 2200
      or jsonb_typeof(scene->'label') is distinct from 'string'
      or char_length(btrim(scene->>'label')) not between 1 and 100 then
      raise exception 'Invalid manuscript scene or worker-owned field' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

create trigger validate_explainer_manuscript_before_insert
before insert on public.explainer_exports
for each row when (current_user = 'authenticated')
execute function public.validate_explainer_manuscript();

grant insert (scenes, music_brief) on public.explainer_exports to authenticated;
notify pgrst, 'reload schema';
