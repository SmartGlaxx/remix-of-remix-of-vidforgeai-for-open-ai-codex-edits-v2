CREATE TABLE public.title_ideas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 150),
  niche text NOT NULL DEFAULT '' CHECK (char_length(niche) <= 300),
  style text CHECK (style IS NULL OR char_length(style) <= 40),
  favorite boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX title_ideas_owner_title_idx ON public.title_ideas (owner_id, lower(btrim(title)));
CREATE INDEX title_ideas_owner_created_idx ON public.title_ideas (owner_id, created_at DESC, id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.title_ideas TO authenticated;
GRANT ALL ON public.title_ideas TO service_role;
ALTER TABLE public.title_ideas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read their title ideas" ON public.title_ideas FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));
CREATE POLICY "Owners save their title ideas" ON public.title_ideas FOR INSERT TO authenticated WITH CHECK (owner_id = (SELECT auth.uid()));
CREATE POLICY "Owners update their title ideas" ON public.title_ideas FOR UPDATE TO authenticated USING (owner_id = (SELECT auth.uid())) WITH CHECK (owner_id = (SELECT auth.uid()));
CREATE POLICY "Owners delete their title ideas" ON public.title_ideas FOR DELETE TO authenticated USING (owner_id = (SELECT auth.uid()));