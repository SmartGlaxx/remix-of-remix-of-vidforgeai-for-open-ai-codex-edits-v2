CREATE TABLE public.story_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  category text NOT NULL CHECK (category IN ('director', 'explainer')),
  project_type text,
  progress text NOT NULL DEFAULT '',
  caption_config jsonb,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX story_projects_owner_updated_idx ON public.story_projects (owner_id, updated_at DESC, id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.story_projects TO authenticated;
GRANT ALL ON public.story_projects TO service_role;

ALTER TABLE public.story_projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners read their projects" ON public.story_projects FOR SELECT TO authenticated USING (owner_id = (select auth.uid()));
CREATE POLICY "Owners create their projects" ON public.story_projects FOR INSERT TO authenticated WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "Owners update their projects" ON public.story_projects FOR UPDATE TO authenticated USING (owner_id = (select auth.uid())) WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "Owners delete their projects" ON public.story_projects FOR DELETE TO authenticated USING (owner_id = (select auth.uid()));

CREATE FUNCTION public.touch_story_project() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER story_projects_touch BEFORE UPDATE ON public.story_projects FOR EACH ROW EXECUTE FUNCTION public.touch_story_project();