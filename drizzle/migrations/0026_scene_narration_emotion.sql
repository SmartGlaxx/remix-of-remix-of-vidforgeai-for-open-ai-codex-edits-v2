alter table public.explainer_exports
  add column voice_emotion text
  check (voice_emotion in ('neutral', 'happy', 'sad', 'angry', 'fearful', 'surprised'));

grant insert (voice_emotion) on public.explainer_exports to authenticated;

alter table public.character_film_takes
  add column narration jsonb;

notify pgrst, 'reload schema';
