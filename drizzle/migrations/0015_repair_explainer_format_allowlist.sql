ALTER TABLE public.explainer_exports
  DROP CONSTRAINT IF EXISTS explainer_exports_format_check,
  ADD CONSTRAINT explainer_exports_format_check
  CHECK (format IN ('illustrated','whiteboard','comic','silhouette','papercut','motiongraphics','data','kinetic','maps','scientific','parallax'));