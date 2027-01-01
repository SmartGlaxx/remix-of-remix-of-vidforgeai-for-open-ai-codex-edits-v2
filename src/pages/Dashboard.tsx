import { preferredPlatform } from "@/components/social/monetizationPreference";
import { AuthContext } from "@/contexts/authState";
import HookCheck from "@/components/explainer/HookCheck";
import WatermarkSettings, { useWatermarkPreview } from "@/components/common/WatermarkSettings";
import { activeTake } from "@/components/dashboard/studioClipUtils";
import SocialReadinessPage from "@/components/social/SocialReadinessPage";
import Explainer from "./Explainer";
import StoryFramesPage from "@/components/dashboard/StoryFramesPage";
import CreatePage from "@/components/dashboard/CreatePage";
import StudioClipPlayer from "@/components/dashboard/StudioClipPlayer";
import "@/components/dashboard/workspace.css";
import { ThemeProvider, useTheme } from "next-themes";
import { WorkspaceAppearanceProvider, useWorkspaceAppearance } from "@/contexts/WorkspaceAppearance";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Sparkles, FolderKanban, BookOpen, GitBranch, Images, Clapperboard, Check, Beaker, Film, Download, Boxes, Activity, Settings, MoreHorizontal, X, ArrowRight, Sun, Moon, Music2, PanelLeftClose, PanelLeftOpen, ChevronRight, Plus, Image as ImageIcon } from "lucide-react";
import { stages, stageOf, stagePath, nextStage } from "@/components/dashboard/workflow";
import { Panel, Pill, Kv, EmptyState, pad2, clock } from "@/components/dashboard/WorkspaceUI";
import { Button } from "@/components/ui/button";
import Sidebar from "@/components/dashboard/Sidebar";
import ScriptStep from "@/components/dashboard/steps/ScriptStep";
import VisualsStep from "@/components/dashboard/steps/VisualsStep";
import StudioClipPanel from "@/components/dashboard/StudioClipPanel";
import StudioSequencePanel from "@/components/dashboard/StudioSequencePanel";
import { useProject } from "@/contexts/ProjectContext";
import ProjectsPage from "@/components/projects/ProjectsPage";
import NewProjectButton from "@/components/projects/NewProjectButton";
import ProjectNameGate from "@/components/projects/ProjectNameGate";
import { createProject, type ProjectSlot } from "@/components/projects/storyProjects";
import { DirectorProjects, useDirectorProjects, directorProgress, hasFilmContent, readDeviceFilm } from "@/components/projects/DirectorProjects";
import { saveStatusLabel } from "@/components/projects/useProjectAutosave";
import { MusicStudioPage, StoryCanvasPage, ShotLabPage, AssetsPage, ProductionPage, SettingsPage } from "@/components/dashboard/WorkflowPages";

export const workspacePages = [
  { id: "projects", label: "Projects", icon: FolderKanban, group: "01 · STORY" },
  { id: "script", label: "Script", icon: BookOpen, group: "01 · STORY" },
  { id: "story-canvas", label: "Story Canvas", icon: GitBranch, group: "01 · STORY" },
  { id: "story-frames", label: "Story Frames", icon: Images, group: "01 · STORY" },
  { id: "storyboard", label: "Storyboard", icon: Images, group: "01 · STORY" },
  { id: "director", label: "Director", icon: Clapperboard, group: "02 · SHOOT" },
  { id: "shot-lab", label: "Shot Lab", icon: Beaker, group: "02 · SHOOT" },
  { id: "music", label: "Music", icon: Music2, group: "03 · FINISH" },
  { id: "final-cut", label: "Final cut", icon: Film, group: "03 · FINISH" },
  { id: "export", label: "Export", icon: Download, group: "03 · FINISH" },
];
export const supportingPages = [
  { id: "create", label: "Create", icon: Sparkles },
  { id: "explainer", label: "Explainer Studio", icon: Film },
  { id: "social-readiness", label: "Social Readiness Lab", icon: Activity },
  { id: "assets", label: "Assets", icon: Boxes },
  { id: "production", label: "Production", icon: Activity },
  { id: "settings", label: "Settings", icon: Settings },
];

function DashboardInner() {
  const user = useContext(AuthContext)?.user?.id;
  const { accent, fontFamily } = useWorkspaceAppearance();
  const { resolvedTheme, setTheme } = useTheme();
  const { pathname, search } = useLocation();
  const currentPath = pathname.replace(/\/$/, "").split("/").at(-1);
  const page = [...workspacePages, ...supportingPages].find((item) => item.id === currentPath);
  // Only actual Explainer step navigation should reset scroll, not filters or selections.
  const explainerStageId = currentPath === "explainer"
    ? (stages.find(item => item.id === new URLSearchParams(search).get("stage")) || stages[0]).id
    : undefined;
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [visited, setVisited] = useState<string[]>([]);
  const scroll = useRef<HTMLDivElement>(null);
  const { topic, selectedTitle, studioClips, studioSequence, pendingStudioSequence, scriptSections, visualScenes, setStudioDraft,
    watermark, setWatermark, exportResolution, setExportResolution, studioBusy, sequenceBusy, storyFrames, setStoryFrames } = useProject();
  const exportBranding = useWatermarkPreview(watermark);
  const brandingShot = studioClips.find(shot => activeTake(shot)?.status === "passed" && activeTake(shot)?.videoUrl);
  const brandingClip = brandingShot && activeTake(brandingShot)?.videoUrl;
  const navigate = useNavigate();
  const director = useDirectorProjects();
  // Story Frames made inside a Director film are saved with that film; the saved copy is only read when the page opens.
  const storySlot = useMemo<ProjectSlot | undefined>(() => director.activeId ? {
    id: director.activeId, state: storyFrames, caption_config: storyFrames.captions ?? null,
    save: (slice, value, extra) => setStoryFrames(saved => ({ ...saved, [slice]: value, ...(extra?.caption_config ? { captions: extra.caption_config } : {}) })),
    checkpoint: async (slice,value,extra)=>{
      const current = readDeviceFilm().storyFrames ?? {};
      await director.checkpoint(director.activeId!,{storyFrames:{...current,[slice]:value,...(extra?.caption_config ? {captions:extra.caption_config} : {})}});
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a fresh slot per open film is enough
  } : undefined, [director.activeId]);
  useEffect(() => {
    if (page) setVisited((items) => items.includes(page.id) ? items : [...items, page.id]);
    scroll.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname, explainerStageId, page]);
  if (pathname === "/dashboard" || pathname === "/dashboard/" || ["sequence", "timeline"].includes(currentPath)) return <Navigate to={["sequence", "timeline"].includes(currentPath) ? "/dashboard/final-cut" : "/dashboard/create"} replace />;
  if (!page) return <Navigate to="/dashboard/script" replace />;
  const title = topic || selectedTitle || "Untitled project";
  // Explainer projects and the project list name themselves; the header names the open Director film elsewhere.
  const filmPage = workspacePages.some(item => item.id === page.id && item.id !== "projects");
  const isExplainer = page.id === "explainer";
  // A film page is never usable without a named, saved project, or its work would be kept nowhere.
  const needsName = filmPage && !director.activeId;
  const shown = (id: string) => !needsName && visited.includes(id);
  const nameFilm = async (name: string) => {
    const film = readDeviceFilm();
    if (hasFilmContent(film)) {
      // Work already on this device moves into the newly named film without interrupting it.
      const project = await createProject({ title: name, category: "director", state: film, progress: directorProgress(film) });
      director.adopt(project.id);
    } else {
      const monetizationPlatform = preferredPlatform(user);
      director.open(await createProject({ title: name, category: "director",
        ...(monetizationPlatform ? {state:{scriptDraft:{monetizationPlatform}}} : {}) }));
    }
  };
  const explainerParams = new URLSearchParams(search);
  const stage = isExplainer ? stages.find(item => item.id === explainerParams.get("stage")) || stages[0] : stageOf(page.id);
  const workflowHref = (item: typeof stages[number]) => {
    if (!isExplainer) return stagePath(item);
    const next = new URLSearchParams(search); next.set("stage", item.id);
    return `/dashboard/explainer?${next}`;
  };
  const upcoming = stage && nextStage(stage);
  const approvedShots = studioClips.filter(shot => activeTake(shot)?.status === "passed").length;
  const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
  const scriptWords = scriptSections.reduce((sum, scene) => sum + words(scene.text), 0);
  const focusScene = (index: number) => { const field = document.querySelector<HTMLElement>(`[aria-label="Script section ${index + 1}"]`); field?.scrollIntoView?.({ block: "center" }); field?.focus(); };
  return (
    <div data-accent={accent} data-font-family={fontFamily} className="director-shell flex h-screen overflow-hidden bg-background">
      <Sidebar collapsed={collapsed} explainerSearch={isExplainer ? search : undefined} />
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="director-header flex flex-wrap items-center justify-between gap-4 border-b border-border px-5 py-4 md:px-8">
          <div className="min-w-0 flex items-center gap-3">
            <Button variant="ghost" size="icon" className="hidden lg:inline-flex shrink-0" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>{collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</Button>
            {filmPage ? <div className="strip-left">
              <NavLink to="/dashboard/projects" className="strip-video" aria-label={`Switch video, current: ${title}`} title="Switch video"><Film size={15} className="shrink-0" /><span>{title}</span></NavLink>
              <ChevronRight size={15} className="strip-trail" aria-hidden />
              <span className="strip-page">{page.label}</span>
            </div> : <span className="strip-global">{page.id === "create" ? "Creation workspace" : page.label}</span>}
            {filmPage && <span role="status" className="header-project-status"><Pill tone={director.status === "error" || !director.activeId ? "warn" : "ok"}>{director.activeId ? saveStatusLabel[director.status] : "Not named yet"}</Pill></span>}
          </div>
          <div className="flex items-center gap-3">
            {!["projects", "create"].includes(page.id) && <NewProjectButton compact />}
            <Button variant="outline" size="icon" aria-label="Toggle light and dark mode" onClick={() => setTheme(resolvedTheme === "light" ? "dark" : "light")}>{resolvedTheme === "light" ? <Moon size={18} /> : <Sun size={18} />}</Button>

          </div>
        </header>
        {stage && <div className="workflow-bar"><nav aria-label="Video workflow">{stages.map((item, index) => <Link key={item.id} to={workflowHref(item)} className="flow-step" title={item.hint} aria-current={item.id !== stage.id ? undefined : isExplainer || item.pages[0].id === page.id ? "page" : "step"}><span className="step-number" aria-hidden>{pad2(index + 1)}</span>{item.label}</Link>)}</nav>
          <div className="workflow-meta">{isExplainer ? <Pill tone="iris">Explainer workspace</Pill> : studioSequence ? <Pill tone="ok">Final cut stitched</Pill> : approvedShots ? <Pill tone="iris">{approvedShots} approved {approvedShots === 1 ? "shot" : "shots"}</Pill> : <span>{stage.hint}</span>}</div></div>}
        {stage && isExplainer && <div className="stage-tools"><span className="text-xs text-muted-foreground">One video · five steps</span>{upcoming && <Link to={workflowHref(upcoming)} className="stage-next">Next: {upcoming.label}<ArrowRight size={14} aria-hidden /></Link>}</div>}
        {stage && !isExplainer && <div className="stage-tools"><nav aria-label={`${stage.label} tools`}>{stage.pages.map((item) => <NavLink key={item.id} to={`/dashboard/${item.id}`} className="stage-tool">{item.label}{item.advanced && <small>Director tool</small>}</NavLink>)}</nav>
          {upcoming && <Link to={stagePath(upcoming)} className="stage-next">Next: {upcoming.label}<ArrowRight size={14} aria-hidden /></Link>}</div>}
        <div ref={scroll} className="workspace-scroll flex-1 overflow-y-auto px-4 py-5 pb-24 md:px-5 md:py-5 lg:pb-7" data-workspace-scroll data-page={page.id}>
          <div className="mx-auto w-full">
            {/* Keep visited tools mounted so navigation cannot interrupt in-flight work. */}
            {needsName && <ProjectNameGate kind="film" initialTitle={topic || selectedTitle || new URLSearchParams(search).get("title") || ""} onSubmit={nameFilm} />}
            {shown("script") && <div hidden={page.id !== "script"}>
              <div className="workspace-page-head"><div><h2>Script</h2><p>The words every shot is built from. Each scene becomes a run of shots on the Storyboard.</p></div><Button asChild><NavLink to="/dashboard/storyboard">Continue to Storyboard</NavLink></Button></div>
              <div className="ws-split">
                <Panel title="Scenes" action={<span className="ws-mono text-muted-foreground">{scriptSections.length}</span>}><div className="ws-pad ws-stack" style={{ gap: 4 }}>
                  {scriptSections.map((scene, index) => <button key={index} type="button" className="outline-entry" onClick={() => focusScene(index)}><span className="scene-num">{pad2(index + 1)}</span><span className="grow">{scene.section || `Scene ${index + 1}`}</span><span className="ws-mono">{clock(words(scene.text) / 140 * 60)}</span></button>)}
                  {!scriptSections.length && <p className="px-2 py-3 text-xs text-muted-foreground">Your scenes appear here when you write your script.</p>}
                </div></Panel>
                <Panel title="Screenplay" action={<Pill tone="iris">Draft</Pill>}><div className="script-panel-body"><ScriptStep /></div></Panel>
                <Panel title="Script details"><div className="ws-pad ws-stack">
                  <div><Kv label="Scenes">{scriptSections.length}</Kv><Kv label="Words">{scriptWords}</Kv><Kv label="Spoken length">{clock(scriptWords / 140 * 60)}</Kv></div>
                  <p className="text-xs text-muted-foreground">Open a scene on the Storyboard to see the shots it becomes.</p>
                  {scriptSections.map((scene, index) => <NavLink key={index} to={`/dashboard/storyboard?scene=${index}`} className="outline-entry"><span className="scene-num">{pad2(index + 1)}</span><span className="grow">Board {scene.section || `scene ${index + 1}`}</span></NavLink>)}
                </div></Panel>
              </div>
            </div>}
            {page.id === "explainer" && <Explainer />}
            {page.id === "create" && <CreatePage />}
            {page.id === "projects" && <ProjectsPage />}
            {!needsName && page.id === "story-canvas" && <StoryCanvasPage />}
            {shown("story-frames") && <div hidden={page.id !== "story-frames"}><StoryFramesPage project={storySlot} videoTitle={title} seedScript standaloneHooks /></div>}
            {shown("storyboard") && <div hidden={page.id !== "storyboard"}>
              <div className="workspace-page-head"><div><h2>Storyboard</h2><p>Every shot in story order. Each shot begins on its start frame and arrives at its end frame — both are needed before directing.</p></div><Button asChild><NavLink to="/dashboard/director"><Plus size={15} />New shot</NavLink></Button></div><section className="mb-5">
                {visualScenes.length > 1 ? <div className="shot-grid">{visualScenes.slice(0, -1).map((scene, index) => { const end = visualScenes[index + 1]; const shot = studioClips.find(item => item.firstFrame === scene.imageUrl && scene.imageUrl); const done = shot && activeTake(shot)?.status === "passed"; const ready = scene.imageUrl && end.imageUrl; return <article key={scene.id} className="ws-panel shot-board">
                  <div className="flex items-center justify-between gap-2"><h3>Shot {pad2(index + 1)}</h3>{shot && <span className="ws-mono text-muted-foreground">{clock(shot.durationSeconds)}</span>}</div>
                  <p className="truncate text-xs text-muted-foreground">{scene.section || `Scene ${index + 1}`}{scene.cameraAngle ? ` · ${scene.cameraAngle}` : ""}</p>
                  <div className="frames-pair"><div className="frame-view"><span className="badge">Start</span>{scene.imageUrl ? <img src={scene.imageUrl} alt={`Shot ${index + 1} start frame`} /> : <ImageIcon size={18} />}</div><div className="frame-view"><span className="badge">End</span>{end.imageUrl ? <img src={end.imageUrl} alt={`Shot ${index + 1} end frame`} /> : <ImageIcon size={18} />}</div></div>
                  <div className="mb-3 flex"><Pill tone={done ? "ok" : ready ? "iris" : "warn"}>{done ? "Approved" : ready ? "Frames ready" : "Missing frame"}</Pill></div>
                  <Button size="sm" variant="outline" className="w-full" onClick={() => { setStudioDraft((draft) => ({ ...draft, startFrame: scene.imageUrl || "", endFrame: end.imageUrl || "", prompt: [scene.prompt || scene.text,scene.openingMotion].filter(Boolean).join("\n") })); navigate("/dashboard/director"); }}><Clapperboard size={15} />Direct this shot</Button></article>; })}</div> : <div className="ws-panel"><EmptyState icon={<Images />} title="No shots yet">Generate at least two storyboard frames to create a start/end pair for a shot.</EmptyState></div>}
              </section><details className="workspace-card" open={visualScenes.length < 2}><summary className="cursor-pointer font-bold">Create and manage storyboard frames</summary><div className="mt-5"><VisualsStep /></div></details>
            </div>}
            {shown("director") && <div className="director-page" hidden={page.id !== "director"}><StudioClipPanel visible={page.id === "director"} includeSequence={false} requestedShotId={new URLSearchParams(search).get("shot")} /></div>}
            {!needsName && page.id === "shot-lab" && <ShotLabPage />}
            {shown("music") && <div hidden={page.id !== "music"}><MusicStudioPage /></div>}
            {(shown("final-cut") || !isExplainer && page.id === "export" && (pendingStudioSequence || studioSequence?.hookCheckId && !studioSequence.hookReport)) && <div hidden={page.id !== "final-cut"}>
              <StudioSequencePanel exportProjectId={director.activeId ?? undefined} onCheckpoint={pending=>director.activeId ? director.checkpoint(director.activeId,{pendingStudioSequence:pending}) : Promise.resolve()} onReviewShot={id=>navigate(`/dashboard/director?shot=${encodeURIComponent(id)}`)} />
            </div>}
            {shown("export") && <div hidden={page.id !== "export"} className="space-y-5">
              <div className="workspace-page-head"><div><h2>Export</h2><p>The stitched sequence, ready for delivery. Download the final cut at its original speed or choose a different speed in the player.</p></div></div>
              <div className="ws-twocol">
                <Panel title="Output preview" action={<Pill tone={studioSequence ? "ok" : "warn"}>{studioSequence ? "Ready" : "Missing input"}</Pill>}><div className="ws-pad">{studioSequence ? <StudioClipPlayer label="Export preview" exportProjectId={director.activeId ?? undefined} videoUrl={studioSequence.videoUrl} saved={studioSequence.saved} /> : <div className="draft-viewport"><div className="preview-placeholder"><Film className="mx-auto mb-4" size={32} /><h3>Your finished film will appear here</h3><p>Stitch your approved shots in Final cut to prepare your download.</p></div></div>}</div></Panel>
                <Panel title="Delivery settings"><div className="ws-pad ws-stack">
                  <div><Kv label="Video">{title}</Kv><Kv label="Output">Original stitched video</Kv><Kv label="Resolution">{exportResolution}</Kv><Kv label="Approved shots">{approvedShots}</Kv>{studioSequence?.durationSeconds ? <Kv label="Sequence duration">{clock(studioSequence.durationSeconds)}</Kv> : null}</div>
                  {!studioSequence && <div className="ws-note" data-tone="warn">Approve takes in Director, then stitch them in Final cut to create an export.</div>}
                  {studioSequence ? null : <Button asChild className="w-full"><NavLink to="/dashboard/final-cut">Open Final cut</NavLink></Button>}
                </div></Panel>
              </div>
              {studioSequence && <HookCheck report={studioSequence.hookReport} planned={!!studioSequence.hookCheckId}
                onScene={studioSequence.shotIds ? index=>{const id=studioSequence.shotIds?.[index]; if (id) navigate(`/dashboard/director?shot=${encodeURIComponent(id)}`);} : undefined}/>}
              <Panel title="Export history"><div className="ws-pad">{studioSequence ? <Kv label="Latest stitch"><span className="ws-mono break-all">{studioSequence.jobId || "Saved sequence"}</span></Kv> : <EmptyState title="No export history">Stitch the Final cut to save its export here.</EmptyState>}</div></Panel>
              <details className="ws-panel ws-pad space-y-3">
                <summary className="cursor-pointer font-semibold">Branding for the next stitch</summary>
                <WatermarkSettings config={watermark} onChange={setWatermark} resolution={exportResolution} onResolution={setExportResolution} disabled={studioBusy || sequenceBusy} />
                {brandingClip && <StudioClipPlayer label="Live branding preview" videoUrl={brandingClip} saved
                  watermark={exportBranding} aspectRatio={brandingShot?.aspectRatio} active={page.id === "export"} />}
              </details>
            </div>}
            {page.id === "social-readiness" && <SocialReadinessPage />}
            {page.id === "assets" && <AssetsPage />}
            {page.id === "production" && <ProductionPage />}
            {page.id === "settings" && <SettingsPage />}
          </div>
        </div>
      </main>
      <nav aria-label="Mobile navigation" className="mobile-bottom-nav lg:hidden">
        <NavLink to="/dashboard/projects" className={({ isActive }) => `mobile-nav-item ${isActive ? "is-active" : ""}`}><FolderKanban /><span>Projects</span></NavLink>
        {stages.slice(0, 3).map((item) => { const Icon = workspacePages.find(entry => entry.id === item.pages[0].id)!.icon; return <Link key={item.id} to={workflowHref(item)} className={`mobile-nav-item ${stage?.id === item.id ? "is-active" : ""}`}><Icon /><span>{item.label}</span></Link>; })}
        <button type="button" onClick={() => setMoreOpen((open) => !open)} className={`mobile-nav-item ${moreOpen ? "is-active" : ""}`} aria-expanded={moreOpen}><MoreHorizontal /><span>More</span></button>
        {moreOpen && <div className="mobile-more-menu"><div className="flex items-center justify-between px-2 pb-2"><span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">More pages</span><button onClick={() => setMoreOpen(false)} aria-label="Close menu"><X className="h-4 w-4" /></button></div>{[...stages.slice(3).map(item => ({ id: item.pages[0].id, label: item.label, icon: workspacePages.find(entry => entry.id === item.pages[0].id)!.icon })), ...workspacePages.filter(entry => ["story-canvas", "story-frames", "shot-lab", "music"].includes(entry.id)), ...supportingPages].map(({ id, label, icon: Icon }) => <NavLink key={id} to={`/dashboard/${id}`} onClick={() => setMoreOpen(false)} className="mobile-more-link"><Icon className="h-4 w-4" />{label}</NavLink>)}</div>}
      </nav>
    </div>
  );
}
export default function Dashboard() {
  return <ThemeProvider attribute="class" defaultTheme="dark"><WorkspaceAppearanceProvider><DirectorProjects><DashboardInner /></DirectorProjects></WorkspaceAppearanceProvider></ThemeProvider>;
}
