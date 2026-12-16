import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Clapperboard, Film, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useProject } from "@/contexts/ProjectContext";
import { explainerTypeName } from "@/components/explainer/explainerTypes";
import ProjectComponentsInspector from "@/components/dashboard/ProjectComponentsInspector";
import NewProjectButton from "./NewProjectButton";
import { directorProgress, hasFilmContent, readDeviceFilm, useDirectorProjects } from "./DirectorProjects";
import { createProject, deleteProject, fetchProject, listProjects, projectPath, type StoryProjectSummary } from "./storyProjects";

const PAGE = 24;
let adopting = false;
const ago = (iso: string) => {
  const minutes = Math.round((Date.parse(iso) - Date.now()) / 60000);
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  return Math.abs(minutes) < 60 ? format.format(minutes, "minute") : Math.abs(minutes) < 1440 ? format.format(Math.round(minutes / 60), "hour") : format.format(Math.round(minutes / 1440), "day");
};

export default function ProjectsPage() {
  const { studioBusy, sequenceBusy, topic, selectedTitle } = useProject();
  const director = useDirectorProjects();
  const navigate = useNavigate();
  const [limit, setLimit] = useState(PAGE);
  const [opening, setOpening] = useState("");
  const [removing, setRemoving] = useState<StoryProjectSummary | null>(null);
  const [error, setError] = useState("");
  const query = useQuery({ queryKey: ["story-projects", limit], queryFn: () => listProjects(limit), placeholderData: keepPreviousData });
  const { refetch } = query;

  // A film made before projects existed lives only on this device: keep it by turning it into a project once.
  useEffect(() => {
    const film = readDeviceFilm();
    if (director.activeId || adopting || !hasFilmContent(film)) return;
    adopting = true;
    createProject({ title: film.topic || film.selectedTitle || "Untitled film", category: "director", state: film, progress: directorProgress(film) })
      .then((project) => { director.adopt(project.id); return refetch(); })
      .catch(() => { /* stays on this device; tried again on the next visit */ })
      .finally(() => { adopting = false; });
  }, [director, refetch]);

  async function openProject(project: StoryProjectSummary) {
    setError("");
    if (project.category === "explainer" || project.id === director.activeId) { navigate(projectPath(project)); return; }
    if (studioBusy || sequenceBusy) { setError("Wait for the current render to finish before opening another film."); return; }
    setOpening(project.id);
    try {
      const full = await fetchProject(project.id);
      if (!full) throw new Error("missing");
      navigate(projectPath(project));
      director.open(full);
    } catch { setError("This project could not be opened. Check your connection and try again."); setOpening(""); }
  }
  async function remove() {
    if (!removing) return;
    try { await deleteProject(removing.id); director.close(removing.id); setRemoving(null); await refetch(); }
    catch { setError("The project could not be deleted. Check your connection and try again."); setRemoving(null); }
  }

  const projects = query.data?.projects ?? [];
  const total = query.data?.total ?? 0;
  return <div className="space-y-6">
    <div className="workspace-page-head"><div><h2>Projects</h2><p>Every film and explainer you start is saved here as you work. Open one to continue where you left off.</p></div><NewProjectButton className="workspace-export" /></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {query.isPending && <p role="status" className="text-sm text-muted-foreground">Loading your projects…</p>}
    {query.isError && <p role="alert" className="text-sm text-destructive">Your projects could not be loaded. Check your connection and try again.</p>}
    {query.isSuccess && !projects.length && <div className="workspace-card cut-empty"><Film className="mb-4 text-primary" size={32} /><h3 className="font-bold">No projects yet</h3><p className="mt-2 text-sm text-muted-foreground">Start a Director film or an Explainer with New project.</p></div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{projects.map((project) => {
      const Icon = project.category === "director" ? Clapperboard : Film;
      const kind = project.category === "director" ? "Director film" : `Explainer · ${project.project_type ? explainerTypeName(project.project_type) : "type not chosen"}`;
      return <article key={project.id} className="workspace-card flex flex-col gap-3">
        <div className="flex items-start gap-3"><Icon aria-hidden className="mt-1 size-6 shrink-0 text-primary" />
          <div className="min-w-0"><h3 className="truncate font-bold">{project.title}</h3><p className="text-xs text-muted-foreground">{kind}{project.id === director.activeId ? " · open now" : ""}</p></div></div>
        <p className="text-sm">{project.progress || "Not started"}</p>
        <p className="text-xs text-muted-foreground">Saved {ago(project.updated_at)}</p>
        <div className="mt-auto flex gap-2"><Button className="flex-1" disabled={!!opening} onClick={() => void openProject(project)}>{opening === project.id ? "Opening…" : "Continue"}</Button>
          <Button variant="outline" size="icon" aria-label={`Delete ${project.title}`} disabled={!!opening} onClick={() => setRemoving(project)}><Trash2 size={16} /></Button></div>
      </article>;
    })}</div>
    {projects.length < total && <Button variant="outline" disabled={query.isFetching} onClick={() => setLimit((n) => n + PAGE)}>Show more projects</Button>}
    <ProjectComponentsInspector title={topic || selectedTitle || "Untitled film"} />
    <AlertDialog open={!!removing} onOpenChange={(open) => { if (!open) setRemoving(null); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>Delete “{removing?.title}”?</AlertDialogTitle><AlertDialogDescription>This removes the project and its saved progress. Finished videos already listed under Your videos are not removed. This cannot be undone.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Keep project</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(e) => { e.preventDefault(); void remove(); }}>Delete project</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </div>;
}
