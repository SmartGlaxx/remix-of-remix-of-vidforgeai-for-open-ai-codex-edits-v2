import AdaptiveVideo from "@/components/common/VideoViewport";
import { useEffect, useState } from "react";
import { Download, Film, Pencil, Play, RefreshCw, Trash2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ProjectThumbnail } from "@/components/projects/ProjectThumbnail";
import { projectArtwork } from "@/components/projects/projectArt";
import { useProjectThumbnails } from "@/components/projects/projectThumbnail";
import { supabase } from "@/integrations/supabase/client";

type SavedFilm = { id: string; title: string; seconds: number; created_at: string; state: string; error: string | null; final_video_path: string | null };

const filmLabels: Record<string, string> = {
  preparing: "Preparing", running: "Generating", assembling: "Assembling", ready: "Ready",
  attention: "Needs attention", billing_paused: "Billing paused", stopped: "Paused", deleting: "Deleting",
};

export default function CharacterVideoHistory({ owner, currentFilm, onChanged, onEdit }: {
  owner: string;
  currentFilm?: { id: string; state: string };
  onChanged: (id: string, action: "retry" | "delete") => void;
  onEdit: (id: string) => void;
}) {
  const [films, setFilms] = useState<SavedFilm[]>([]);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const [media, setMedia] = useState<{ film: SavedFilm; url: string }>();
  const [refresh, setRefresh] = useState(0);
  const [manageTarget, setManageTarget] = useState<{ action: "retry" | "delete"; film: SavedFilm }>();
  const [retryCap,setRetryCap] = useState<string|null>(null);
  const [managing, setManaging] = useState(false);
  const [opening, setOpening] = useState(false);
  const thumbnails = useProjectThumbnails(owner, "character", films.map(film => film.id));

  useEffect(() => {
    let active = true;
    setLoading(true);
    async function load() {
      const { data, count, error } = await supabase.from("character_films")
        .select("id,title,seconds,created_at,state,error,final_video_path", { count: "exact" })
        .eq("owner_id", owner)
        .neq("state", "draft")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(page * pageSize, (page + 1) * pageSize - 1);
      if (!active) return;
      if (error) setListError("Could not load saved films. " + error.message);
      else {
        setListError("");
        setFilms(data ?? []);
        setTotal(count ?? 0);
        if (page > 0 && !(data?.length)) setPage(Math.max(0, Math.ceil((count ?? 0) / pageSize) - 1));
      }
      setLoading(false);
    }
    void load();
    const timer = window.setInterval(load, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [owner, currentFilm?.id, currentFilm?.state, page, pageSize, refresh]);

  async function open(film: SavedFilm, download: boolean) {
    if (!film.final_video_path) return;
    setOpening(true);
    setError("");
    try {
      const { data, error } = await supabase.storage.from("film-media")
        .createSignedUrl(film.final_video_path, 3600, download ? { download: `film-${film.id}.mp4` } : undefined);
      if (error || !data?.signedUrl) throw new Error(error?.message ?? "The video is unavailable.");
      if (download) window.location.assign(data.signedUrl);
      else setMedia({ film, url: data.signedUrl });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not open this film.");
    } finally { setOpening(false); }
  }

  async function manage(action: "retry" | "delete", film: SavedFilm, confirmed = false) {
    if (managing) return;
    setManaging(true);
    setError("");
    try {
      const { data, error } = await supabase.functions.invoke("character-film", {
        body: { action, id: film.id, ...(action === "retry" && confirmed ? { ack_uncertain: true, ...(retryCap && {cap_cents:Math.round(Number(retryCap)*100)}) } : {}) },
      });
      if (error || !data?.ok) {
        const detail = await error?.context?.json?.().catch(() => null);
        if (action === "retry" && (detail?.requires_confirmation || data?.requires_confirmation)) {
          const currentCap = detail?.cap_cents ?? data?.cap_cents;
          setRetryCap(currentCap ? (currentCap/100).toFixed(2) : null);
          setManageTarget({ action, film });
          return;
        }
        throw new Error(detail?.error ?? data?.error ?? error?.message ?? "Could not manage this video.");
      }
      if (action === "delete") setMedia(current => current?.film.id === film.id ? undefined : current);
      setManageTarget(undefined);
      setRefresh(value => value + 1);
      onChanged(film.id, action);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not manage this video.");
    } finally { setManaging(false); }
  }

  return <section aria-label="Your videos" className="explainer-panel space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-xl font-semibold">Your videos</h3>
      <label className="text-xs text-muted-foreground">Per page{" "}
        <select aria-label="Films per page" className="rounded-lg border bg-background p-2 text-foreground"
          value={pageSize} onChange={event => { setPage(0); setPageSize(Number(event.target.value)); }}>
          {[10, 20, 30, 40, 50].map(size => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
    </div>
    {media && <AdaptiveVideo key={media.url} src={media.url} aria-label={media.film.title} speedExport={{ kind: "character", id: media.film.id, downloadOriginal: () => void open(media.film, true), originalDisabled: opening }} controls playsInline className="aspect-video w-full rounded-xl bg-black" />}
    {listError && <p role="alert">{listError}</p>}
    {error && !manageTarget && <p role="alert">{error}</p>}
    {loading ? <p role="status" className="text-sm text-muted-foreground">Loading saved films…</p> :
      !films.length && !listError ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Film className="h-4 w-4" />Your films will appear here.</p> :
      <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">{films.map(film =>
        <article key={film.id} className="space-y-2 rounded-xl border bg-background/50 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <ProjectThumbnail className="aspect-video w-24 shrink-0 rounded-md" fallback={projectArtwork({ category: "explainer", project_type: "character" })} candidates={thumbnails[film.id]} />
            <div className="min-w-0"><h4 className="font-medium">{film.title}</h4>
              <p className={film.state === "attention" || film.state === "billing_paused" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
                {filmLabels[film.state] ?? film.state}
              </p>
            </div>
          </div>
          {film.error && film.state !== "deleting" && <p className="text-sm text-muted-foreground">{film.error}</p>}
          <p className="text-xs text-muted-foreground">{new Date(film.created_at).toLocaleDateString()}</p>
          <div className="flex flex-wrap gap-2">
            {film.final_video_path && film.state !== "deleting" && <>
              <Button size="sm" variant="outline" disabled={opening || managing} onClick={() => void open(film, false)}><Play className="mr-2 h-4 w-4" />Play</Button>
              <Button size="sm" variant="outline" disabled={opening || managing} onClick={() => void open(film, true)}><Download className="mr-2 h-4 w-4" />Download MP4</Button>
              <Button size="sm" variant="outline" disabled={opening || managing} onClick={() => onEdit(film.id)}><Pencil className="mr-2 h-4 w-4" />Edit scenes & music</Button>
            </>}
            {["attention", "billing_paused"].includes(film.state) &&
              <Button size="sm" variant="outline" disabled={managing} onClick={() => void manage("retry", film)}><RefreshCw className="mr-2 h-4 w-4" />Retry</Button>}
            <Button size="sm" variant="outline" disabled={managing} onClick={() => { setError(""); setManageTarget({ action: "delete", film }); }}>
              <Trash2 className="mr-2 h-4 w-4" />Delete
            </Button>
          </div>
        </article>)}</div>}
    {total > pageSize && <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>Page {page + 1} of {Math.ceil(total / pageSize)}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={loading || page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
        <Button size="sm" variant="outline" disabled={loading || (page + 1) * pageSize >= total} onClick={() => setPage(page + 1)}>Next</Button>
      </div>
    </div>}
    <AlertDialog open={!!manageTarget} onOpenChange={open => { if (!open && !managing) setManageTarget(undefined); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{manageTarget?.action === "delete" ? "Delete this video?" : "Retry this video?"}</AlertDialogTitle>
          <AlertDialogDescription>{manageTarget?.action === "delete"
            ? "This permanently removes the film and its saved video files. A step already running must finish before you can delete it."
            : "The previous provider call may already have been charged. Retrying may incur another charge. Saved scenes and clips will be reused."}</AlertDialogDescription>
          {manageTarget?.action==="retry" && retryCap!==null && <label>Raise film budget if needed (US$)
            <input className="ml-2 w-24 rounded border bg-background p-2" type="number" step="0.01" min="0.04" value={retryCap} onChange={e=>setRetryCap(e.target.value)}/>
          </label>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={managing}>{manageTarget?.action === "delete" ? "Keep video" : "Cancel"}</AlertDialogCancel>
          <AlertDialogAction disabled={managing} className={manageTarget?.action === "delete" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}
            onClick={event => { event.preventDefault(); if (manageTarget) void manage(manageTarget.action, manageTarget.film, true); }}>
            {manageTarget?.action === "delete" ? "Delete video" : "Retry anyway"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}
