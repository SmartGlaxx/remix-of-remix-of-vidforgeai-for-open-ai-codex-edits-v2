alter table public.explainer_exports drop constraint if exists explainer_exports_format_check,
  add constraint explainer_exports_format_check check (format in ('illustrated','whiteboard','comic','silhouette','papercut','motiongraphics','data','kinetic','maps','scientific','parallax'));
