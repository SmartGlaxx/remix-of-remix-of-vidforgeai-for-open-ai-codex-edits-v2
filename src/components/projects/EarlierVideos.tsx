import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pill } from "@/components/dashboard/WorkspaceUI";
import { Button } from "@/components/ui/button";
import { explainerTypeName } from "@/components/explainer/explainerTypes";
import { VIDEO_COLUMNS, formFromVideo, videoStateLabel, type VideoRecord } from "@/components/explainer/projectVideo";
import { supabase } from "@/integrations/supabase/client";
import { timeAgo } from "@/lib/relativeTime";
import { createProject, projectPath } from "./storyProjects";

type Row = Pick<VideoRecord, "id" | "format" | "topic" | "state" | "created_at" | "output_path">;
const SCAN = 200;

/** Explainer videos that no project holds yet (made before projects kept their own video), newest first. */
async function unfiledVideos() {
  const [projects, videos] = await Promise.all([
    // Only each project's video link is read, not its whole saved state; the generated types cannot describe a JSON path.
    supabase.from("story_projects").select("video:state->video" as "id").eq("category", "explainer").order("id").range(0, 999),
    supabase.from("explainer_exports").select("id,format,topic,state,created_at,output_path").order("created_at", { ascending: false }).order("id").range(0, SCAN - 1),
  ]);
  if (projects.error || videos.error) throw new Error((projects.error ?? videos.error)!.message);
  const filed = new Set((projects.data ?? []).flatMap((row) => { const ids = (row as unknown as { video?: { ids?: unknown } | null }).video?.ids; return Array.isArray(ids) ? ids as string[] : []; }));
  return (videos.data as Row[] ?? []).filter((video) => !filed.has(video.id));
}

/** Lets a video made before projects become a project of its own, so it can be reviewed, continued and edited there. */
export default function EarlierVideos() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [shown, setShown] = useState(6);
  const [opening, setOpening] = useState("");
  const [error, setError] = useState("");
  const query = useQuery({ queryKey: ["unfiled-explainer-videos"], queryFn: unfiledVideos });
  const videos = query.data ?? [];
  if (!videos.length) return null;
  async function adopt(row: Row) {
    setOpening(row.id); setError("");
    try {
      const { data, error } = await supabase.from("explainer_exports").select(VIDEO_COLUMNS).eq("id", row.id).maybeSingle();
      if (error || !data) throw new Error("missing");
      const video = data as unknown as VideoRecord;
      const format = video.format || "illustrated";
      const project = await createProject({
        title: video.topic || "Untitled video", category: "explainer", project_type: format, caption_config: video.caption_config ?? undefined,
        state: { form: formFromVideo(video, format).form, video: { ids: [video.id], signature: "" } },
        progress: video.state === "done" && video.output_path ? "Video finished" : video.state === "attention" ? "Video paused" : "Video in production",
      });
      await client.invalidateQueries({ queryKey: ["story-projects"] });
      await client.invalidateQueries({ queryKey: ["unfiled-explainer-videos"] });
      navigate(projectPath(project));
    } catch { setError("This video could not be opened as a project. Check your connection and try again."); setOpening(""); }
  }
  return <section className="ws-panel mt-6 p-4" aria-label="Videos made before projects">
    <div className="ws-panel-head"><h3>Videos made before projects <span className="text-muted-foreground">· {videos.length}{videos.length >= SCAN ? "+" : ""}</span></h3></div>
    <p className="mb-3 text-sm text-muted-foreground">These videos are not in a project yet. Open one as a project to see its saved script and scene guides, continue it if it is unfinished, or edit it.</p>
    {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
    <ul className="space-y-2">{videos.slice(0, shown).map((video) => <li key={video.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
      <div className="min-w-0"><strong className="block truncate">{video.topic || "Untitled video"}</strong><span className="text-xs text-muted-foreground">{explainerTypeName(video.format || "")} · started {timeAgo(video.created_at)}</span></div>
      <div className="flex items-center gap-2"><Pill tone={video.state === "done" && video.output_path ? "ok" : video.state === "attention" ? "warn" : "iris"}>{videoStateLabel(video)}</Pill>
        <Button size="sm" variant="outline" disabled={!!opening} onClick={() => void adopt(video)}>{opening === video.id ? "Opening…" : "Open as project"}</Button></div>
    </li>)}</ul>
    {shown < videos.length && <Button className="mt-3" variant="outline" size="sm" onClick={() => setShown((n) => n + 12)}>Show more</Button>}
  </section>;
}
