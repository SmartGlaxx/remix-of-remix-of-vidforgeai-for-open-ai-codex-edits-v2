import { useEffect, useState } from "react";
import { Download, Film, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type SavedFilm = { id: string; title: string; seconds: number; created_at: string; final_video_path: string | null };

export default function CharacterVideoHistory({ owner, completedFilm }: { owner: string; completedFilm?: string | null }) {
  const [films, setFilms] = useState<SavedFilm[]>([]);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [media, setMedia] = useState<{ url: string; title: string }>();
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      const { data, count, error } = await supabase.from("character_films")
        .select("id,title,seconds,created_at,final_video_path", { count: "exact" })
        .eq("owner_id", owner)
        .not("final_video_path", "is", null)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(page * pageSize, (page + 1) * pageSize - 1);
      if (!active) return;
      if (error) setError("Could not load saved films. " + error.message);
      else { setFilms(data ?? []); setTotal(count ?? 0); }
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [owner, completedFilm, page, pageSize]);

  async function open(film: SavedFilm, download: boolean) {
    if (!film.final_video_path) return;
    setOpening(true);
    setError("");
    try {
      const { data, error } = await supabase.storage.from("film-media")
        .createSignedUrl(film.final_video_path, 3600, download ? { download: `film-${film.id}.mp4` } : undefined);
      if (error || !data?.signedUrl) throw new Error(error?.message ?? "The video is unavailable.");
      if (download) window.location.assign(data.signedUrl);
      else setMedia({ url: data.signedUrl, title: film.title });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not open this film.");
    } finally { setOpening(false); }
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
    {media && <video key={media.url} src={media.url} aria-label={media.title} controls playsInline className="aspect-video w-full rounded-xl bg-black" />}
    {error && <p role="alert">{error}</p>}
    {loading ? <p role="status" className="text-sm text-muted-foreground">Loading saved films…</p> :
      !films.length && !error ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Film className="h-4 w-4" />Your finished films will appear here.</p> :
      <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">{films.map(film =>
        <article key={film.id} className="space-y-2 rounded-xl border bg-background/50 p-4">
          <h4 className="font-medium">{film.title}</h4>
          <p className="text-xs text-muted-foreground">{new Date(film.created_at).toLocaleDateString()}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={opening} onClick={() => void open(film, false)}><Play className="mr-2 h-4 w-4" />Play</Button>
            <Button size="sm" variant="outline" disabled={opening} onClick={() => void open(film, true)}><Download className="mr-2 h-4 w-4" />Download MP4</Button>
          </div>
        </article>)}</div>}
    {total > pageSize && <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>Page {page + 1} of {Math.ceil(total / pageSize)}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={loading || page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
        <Button size="sm" variant="outline" disabled={loading || (page + 1) * pageSize >= total} onClick={() => setPage(page + 1)}>Next</Button>
      </div>
    </div>}
  </section>;
}
