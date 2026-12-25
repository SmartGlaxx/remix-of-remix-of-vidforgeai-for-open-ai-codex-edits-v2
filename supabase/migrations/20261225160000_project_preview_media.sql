alter table public.explainer_exports add column if not exists thumbnail_path text;
--> statement-breakpoint

-- Only a few preview references leave the database. RLS and the explicit owner
-- predicate apply to every project, export and character film, including links
-- read from client-editable project state.
create or replace function public.project_preview_media(
  project_ids uuid[] default '{}', export_ids uuid[] default '{}', character_ids uuid[] default '{}'
) returns table (kind text, id uuid, scene text, scene_bucket text, poster text, video text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  return query
  with projects as materialized (
    select p.id, p.state from public.story_projects p
    where p.owner_id = (select auth.uid()) and p.id = any(project_ids[:100])
  ), links as (
    select p.id as project_id,
      case when link.value ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then link.value::uuid end as export_id
    from projects p
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(p.state #> '{video,ids}') = 'array' then p.state #> '{video,ids}' else '[]'::jsonb end
    ) link(value)
  ), film_links as (
    select p.id as project_id,
      case when f.value ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then f.value::uuid end as film_id
    from projects p cross join lateral (
      select coalesce(p.state->>'characterFilmId', p.state #>> '{characterFilm,id}', p.state #>> '{character,filmId}') as value
    ) f
  ), exports as materialized (
    select e.id, e.created_at, e.thumbnail_path, e.output_path,
      (select coalesce(nullif(s.value->>'image', ''), nullif(s.value->>'image_url', ''))
       from jsonb_array_elements(case when jsonb_typeof(e.scenes) = 'array' then e.scenes else '[]'::jsonb end)
         with ordinality s(value, position)
       where coalesce(nullif(s.value->>'image', ''), nullif(s.value->>'image_url', '')) is not null
       order by s.position limit 1) as picture
    from public.explainer_exports e
    where e.owner_id = (select auth.uid())
      and (e.id = any(export_ids[:100]) or e.id in (select l.export_id from links l))
  ), films as materialized (
    select f.id, f.final_video_path,
      coalesce(
        (select coalesce(nullif(s.board_start_path, ''), nullif(s.frame_path, ''), nullif(s.image_path, ''))
         from public.character_film_shots s
         where s.owner_id = (select auth.uid()) and s.film_id = f.id
           and coalesce(nullif(s.board_start_path, ''), nullif(s.frame_path, ''), nullif(s.image_path, '')) not like '%awaiting-illustration%'
         order by s.index limit 1),
        case when f.image_path not like '%awaiting-illustration%' then nullif(f.image_path, '') end
      ) as picture
    from public.character_films f
    where f.owner_id = (select auth.uid())
      and (f.id = any(character_ids[:100]) or f.id in (select l.film_id from film_links l))
  )
  select 'project'::text, p.id,
    coalesce(e.picture, frames.picture, f.picture,
      jsonb_path_query_first(p.state, '$.studioClips[*].firstFrame ? (@.type() == "string" && @ != "")') #>> '{}',
      jsonb_path_query_first(p.state, '$.visualScenes[*].imageUrl ? (@.type() == "string" && @ != "")') #>> '{}',
      jsonb_path_query_first(p.state, '$.studioClips[*].lastFrame ? (@.type() == "string" && @ != "")') #>> '{}',
      nullif(p.state #>> '{studioDraft,startFrame}', ''), nullif(p.state #>> '{studioDraft,endFrame}', '')),
    case when e.picture is not null then 'film-media' when frames.picture is not null or f.picture is not null then 'character-inputs' else null end,
    e.thumbnail_path, coalesce(e.output_path, f.final_video_path, nullif(p.state #>> '{studioSequence,videoUrl}', ''),
      nullif(p.state #>> '{story,film}', ''), nullif(p.state #>> '{stickStory,film}', ''),
      nullif(p.state #>> '{storyFrames,story,film}', ''), nullif(p.state->>'videoUrl', ''))
  from projects p
  left join lateral (
    select q.picture, q.thumbnail_path, q.output_path from exports q
    join links l on q.id = l.export_id and l.project_id = p.id
    where q.picture is not null or q.thumbnail_path is not null or q.output_path is not null
    order by q.created_at desc, q.id limit 1
  ) e on true
  left join film_links fl on fl.project_id = p.id
  left join films f on f.id = fl.film_id
  left join lateral (
    select coalesce(nullif(frame.value->>'path', ''), nullif(frame.value->>'url', '')) as picture
    from (values (1, p.state #> '{story,frames}'), (2, p.state #> '{stickStory,frames}'),
      (3, p.state #> '{storyFrames,story,frames}'), (4, p.state #> '{storyFrames,stickStory,frames}')) as frame_sets(priority, records)
    cross join lateral jsonb_each(
      case when jsonb_typeof(frame_sets.records) = 'object' then frame_sets.records else '{}'::jsonb end
    ) frame(key, value)
    where coalesce(nullif(frame.value->>'path', ''), nullif(frame.value->>'url', '')) is not null
    order by frame_sets.priority, length(frame.key), frame.key limit 1
  ) frames on true
  union all
  select 'export', e.id, e.picture, 'film-media', e.thumbnail_path, e.output_path from exports e where e.id = any(export_ids[:100])
  union all
  select 'character', f.id, f.picture, 'character-inputs', null, f.final_video_path from films f where f.id = any(character_ids[:100]);
end
$$;
--> statement-breakpoint
revoke all on function public.project_preview_media(uuid[], uuid[], uuid[]) from public;
--> statement-breakpoint
grant execute on function public.project_preview_media(uuid[], uuid[], uuid[]) to authenticated;
