ALTER TABLE public.character_films
  ADD COLUMN music_path text,
  ADD COLUMN output_history jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE public.character_film_takes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  film_id uuid NOT NULL REFERENCES public.character_films(id) ON DELETE CASCADE,
  shot_id uuid NOT NULL REFERENCES public.character_film_shots(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL,
  request_id uuid NOT NULL UNIQUE,
  animation_id uuid,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','submitting','checking','queued','generating','saving','candidate','current','archived','failed','save_failed','discarded')),
  video_path text,
  action text NOT NULL,
  motion_prompt text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.character_film_takes TO authenticated;
GRANT ALL ON public.character_film_takes TO service_role;
ALTER TABLE public.character_film_takes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read character film takes" ON public.character_film_takes
  FOR SELECT TO authenticated USING (owner_id = (select auth.uid()));
CREATE INDEX character_film_takes_owner_created_idx ON public.character_film_takes(owner_id, created_at DESC);
CREATE INDEX character_film_takes_film_idx ON public.character_film_takes(film_id, created_at);
CREATE INDEX character_film_takes_shot_idx ON public.character_film_takes(shot_id, created_at);
CREATE UNIQUE INDEX character_film_takes_one_active_idx ON public.character_film_takes(shot_id)
  WHERE state IN ('pending','submitting','checking','queued','generating','saving');

CREATE OR REPLACE FUNCTION public.claim_character_film(p_id uuid, p_token uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.character_films
  SET lease_token=p_token, lease_until=now()+interval '4 minutes'
  WHERE id=p_id
    AND (
      state IN ('preparing','running','assembling')
      OR (state='ready' AND EXISTS (
        SELECT 1 FROM public.character_film_takes
        WHERE film_id=p_id AND state IN ('pending','submitting','checking','queued','generating','saving')
      ))
    )
    AND (lease_until IS NULL OR lease_until<now());
  RETURN FOUND;
END
$function$;
REVOKE ALL ON FUNCTION public.claim_character_film(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.claim_character_film(uuid,uuid) TO service_role;