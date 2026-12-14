-- The service worker installs the script and its placeholder timeline atomically.
CREATE OR REPLACE FUNCTION public.resize_character_script(
 p_id uuid,p_owner uuid,p_token uuid,p_script text,p_seconds integer,
 p_preparation jsonb,p_chapters jsonb,p_shots jsonb,p_estimated numeric
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE f public.character_films; item jsonb;
BEGIN
 SELECT * INTO f FROM public.character_films WHERE id=p_id AND owner_id=p_owner
 AND lease_token=p_token AND lease_until>now() AND state='preparing' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Film lease is unavailable'; END IF;
 IF f.preparation->>'phase' IS DISTINCT FROM 'script' OR p_preparation->>'phase' IS DISTINCT FROM 'scene'
 OR p_seconds IS NULL OR p_seconds<=f.seconds OR p_seconds>1800
 OR p_script IS NULL OR length(p_script)>20000 OR length(trim(p_script))=0 OR f.narration<>'[]'::jsonb
 OR jsonb_array_length(p_shots)<1 OR jsonb_array_length(p_chapters)<1
 THEN RAISE EXCEPTION 'Invalid script resize'; END IF;
 IF EXISTS(SELECT 1 FROM public.character_film_shots WHERE film_id=p_id AND
 (state<>'pending' OR animation_id IS NOT NULL OR video_path IS NOT NULL OR direction IS NOT NULL
 OR board_start_path IS NOT NULL OR board_end_path IS NOT NULL))
 THEN RAISE EXCEPTION 'Started media cannot be resized'; END IF;
 DELETE FROM public.character_film_shots WHERE film_id=p_id;
 FOR item IN SELECT value FROM jsonb_array_elements(p_shots) LOOP
  INSERT INTO public.character_film_shots(film_id,owner_id,index,chapter,duration,line,purpose,visual,action,transition,image_path)
  VALUES(p_id,p_owner,(item->>'index')::integer,(item->>'chapter')::integer,(item->>'duration')::integer,
  item->>'line',item->>'purpose',item->>'visual',item->>'action',item->>'transition',f.image_path);
 END LOOP;
 UPDATE public.character_films SET script=p_script,seconds=p_seconds,chapters=p_chapters,
 preparation=p_preparation,estimated_usd=p_estimated,updated_at=now() WHERE id=p_id;
END $$;
REVOKE ALL ON FUNCTION public.resize_character_script(uuid,uuid,uuid,text,integer,jsonb,jsonb,jsonb,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.resize_character_script(uuid,uuid,uuid,text,integer,jsonb,jsonb,jsonb,numeric) TO service_role;
NOTIFY pgrst, 'reload schema';
