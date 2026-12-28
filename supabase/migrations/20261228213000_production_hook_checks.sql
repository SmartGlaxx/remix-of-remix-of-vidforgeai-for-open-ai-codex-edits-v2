alter table public.character_films add column if not exists hook_plan jsonb;
alter table public.joined_film_hook_checks
  add column if not exists media_path text,
  add column if not exists clip_seconds jsonb,
  add column if not exists clip_chapters jsonb,
  add column if not exists review_batch integer not null default 0,
  add column if not exists transcript_started boolean not null default false;
notify pgrst, 'reload schema';
