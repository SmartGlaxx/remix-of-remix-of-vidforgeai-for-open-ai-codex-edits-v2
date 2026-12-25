import { useDeferredValue, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Film, LayoutGrid, List, Play, Search, Trash2 } from "lucide-react";
import { EmptyState, Pill } from "@/components/dashboard/WorkspaceUI";
import { timeAgo } from "@/lib/relativeTime";
import { projectArtwork } from "./projectArt";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { ProjectThumbnail } from "./ProjectThumbnail";
import { useProjectThumbnails } from "./projectThumbnail";
import { useProject } from "@/contexts/ProjectContext";
import { explainerTypeName } from "@/components/explainer/explainerTypes";
import ProjectComponentsInspector from "@/components/dashboard/ProjectComponentsInspector";
import NewProjectButton from "./NewProjectButton";
import EarlierVideos from "./EarlierVideos";
import { directorProgress, hasFilmContent, readDeviceFilm, useDirectorProjects } from "./DirectorProjects";
import { createProject, deleteProject, fetchProject, listProjects, projectPath, type ProjectCategory, type StoryProjectSummary } from "./storyProjects";

const PAGE = 24;
let adopting = false;

const kinds: { id: "" | ProjectCategory; label: string }[] = [{ id: "", label: "All types" }, { id: "director", label: "Director films" }, { id: "explainer", label: "Explainers" }];
const directorStages = ["Script in draft", "storyboard frames", "shots directed"];
/** The library's status and how far along a video is, read from its saved progress line. */
export function projectStatus(project: Pick<StoryProjectSummary, "category" | "progress">) {
  const progress = project.progress || "";
  const stage = directorStages.findIndex((label) => progress.includes(label)) + 1;
  if (!progress || progress === "Not started") return { label: "Draft", tone: undefined, share: 0 };
  if (/script/i.test(progress)) return { label: "Scripting", tone: "iris" as const, share: 1 / 4 };
  if (/ready|finished|complete/i.test(progress)) return { label: "Export ready", tone: "ok" as const, share: 1 };
  return { label: "In progress", tone: "iris" as const, share: project.category === "director" && stage ? (stage + 1) / 4 : 0 };
}

export default function ProjectsPage() {
  const { studioBusy, sequenceBusy, topic, selectedTitle } = useProject();
  const director = useDirectorProjects();
  const owner = useAuth().user?.id;
  const navigate = useNavigate();
  const [limit, setLimit] = useState(PAGE);
  const [opening, setOpening] = useState("");
  const [removing, setRemoving] = useState<StoryProjectSummary | null>(null);
  const [error, setError] = useState("");
  const [params, setParams] = useSearchParams();
  const search = params.get("q") ?? "";
  const kind = kinds.find((item) => item.id === params.get("kind"))?.id ?? "";
  const view = params.get("view") === "list" ? "list" : "grid";
  const setParam = (key: string, value: string) => setParams((previous) => { const next = new URLSearchParams(previous); if (value) next.set(key, value); else next.delete(key); return next; }, { replace: true });
  const term = useDeferredValue(search);
  const filtered = !!(term.trim() || kind);
  const query = useQuery({ queryKey: ["story-projects", owner, limit, term, kind], queryFn: () => listProjects(limit, { search: term, category: kind || undefined }), placeholderData: keepPreviousData });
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
  const thumbnails = useProjectThumbnails(owner, "project", projects.map(project => project.id));
  const latest = !filtered ? projects[0] : undefined;
  const kindName = (project: StoryProjectSummary) => project.category === "director" ? "Director film" : "Explainer";
  const formatName = (project: StoryProjectSummary) => project.category === "director" ? "Short film" : project.project_type ? explainerTypeName(project.project_type) : "Type not chosen";
  return <div>
    <div className="workspace-page-head"><div><h2>Projects</h2><p>Your video library</p></div><NewProjectButton label="New Video" /></div>
    {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
    {latest && <section className="ws-feature" aria-label="Continue editing">
      <ProjectThumbnail fallback={projectArtwork(latest)} candidates={thumbnails[latest.id]} />
      <div className="ws-feature-content"><span className="kicker">Continue editing</span><h3>{latest.title}</h3>
        <div className="ws-feature-meta"><span>{kindName(latest)}</span><span>·</span><span>{latest.progress || "Not started"}</span><span>·</span><span>Saved {timeAgo(latest.updated_at)}</span></div>
        <Button className="ws-feature-resume" disabled={!!opening} onClick={() => void openProject(latest)}><Play size={15} />{opening === latest.id ? "Opening…" : "Resume"}</Button></div>
      <span className="ws-feature-index ws-mono">{formatName(latest)}</span>
    </section>}
    <div className="ws-collection"><h3>All videos <span>· {query.isSuccess ? total : "…"}</span></h3>
      <div className="ws-tools">
        <label className="ws-search"><Search size={15} /><span className="sr-only">Search videos</span><input type="search" placeholder="Search videos" value={search} onChange={(e) => setParam("q", e.target.value)} /></label>
        <select className="ws-select" aria-label="Filter by video type" value={kind} onChange={(e) => setParam("kind", e.target.value)}>{kinds.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
        <div className="ws-toggles"><button type="button" aria-label="Grid view" aria-pressed={view === "grid"} onClick={() => setParam("view", "")}><LayoutGrid size={15} /></button><button type="button" aria-label="List view" aria-pressed={view === "list"} onClick={() => setParam("view", "list")}><List size={15} /></button></div>
      </div></div>
    {query.isPending && <div className="ws-panel"><EmptyState title="Loading videos"><span role="status">Retrieving your library…</span></EmptyState></div>}
    {query.isError && <div className="ws-panel"><EmptyState title="Couldn’t load videos" action={<Button variant="outline" onClick={() => void refetch()}>Retry</Button>}><span role="alert">Your projects could not be loaded. Check your connection and try again.</span></EmptyState></div>}
    {query.isSuccess && !projects.length && <div className="ws-panel">{filtered
      ? <EmptyState icon={<Search />} title="No videos found" action={<Button variant="outline" onClick={() => setParams({}, { replace: true })}>Clear filters</Button>}>Clear your filters or try another search.</EmptyState>
      : <EmptyState icon={<Film />} title="Your library is empty" action={<NewProjectButton label="New Video" />}>Start with a Director film or an Explainer.</EmptyState>}</div>}
    <div className={`video-grid ${view === "list" ? "list-layout" : ""}`}>{projects.map((project) => {
      const status = projectStatus(project);
      return <article key={project.id} className="video-card">
        <div className="video-poster"><ProjectThumbnail fallback={projectArtwork(project)} candidates={thumbnails[project.id]} />
          <button type="button" className="video-poster-open" aria-label={`Open ${project.title}`} disabled={!!opening} onClick={() => void openProject(project)} />
          <span className="badge">{kindName(project)}</span>{project.id === director.activeId && <span className="runtime ws-mono">Open now</span>}</div>
        <div className="video-card-body">
          <div className="video-card-row"><button type="button" className="video-card-title" disabled={!!opening} onClick={() => void openProject(project)}>{opening === project.id ? "Opening…" : project.title}</button>
            <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`Delete ${project.title}`} disabled={!!opening} onClick={() => setRemoving(project)}><Trash2 size={15} /></Button></div>
          <div className="video-card-row video-card-attrs"><span className="truncate">{formatName(project)}</span><span className="shrink-0">Saved {timeAgo(project.updated_at)}</span></div>
          <div className="video-card-row video-card-stage"><Pill tone={status.tone}>{status.label}</Pill>
            <div className="flex min-w-0 items-center gap-2"><span className="truncate">{project.progress || "Not started"}</span>{status.share > 0 && <div className="line-meter" role="progressbar" aria-label="Production stages" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(status.share * 100)}><span style={{ width: `${Math.round(status.share * 100)}%` }} /></div>}</div></div>
        </div>
      </article>;
    })}</div>
    {projects.length < total && <Button className="mt-4" variant="outline" disabled={query.isFetching} onClick={() => setLimit((n) => n + PAGE)}>Show more videos</Button>}
    {kind !== "director" && !term.trim() && <EarlierVideos />}
    <div className="mt-6"><ProjectComponentsInspector title={topic || selectedTitle || "Untitled film"} /></div>
    <AlertDialog open={!!removing} onOpenChange={(open) => { if (!open) setRemoving(null); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>Delete “{removing?.title}”?</AlertDialogTitle><AlertDialogDescription>This removes the project and its saved progress. An explainer video it made stays in your account and is listed again under Videos made before projects. This cannot be undone.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Keep project</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(e) => { e.preventDefault(); void remove(); }}>Delete project</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </div>;
}
