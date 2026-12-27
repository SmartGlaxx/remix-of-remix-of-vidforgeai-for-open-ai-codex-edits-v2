import { useEffect, useId, useState } from "react";
import { Check, Minus, PencilLine } from "lucide-react";
import AdaptiveVideo from "@/components/common/VideoViewport";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kv, Pill, pad2 } from "@/components/dashboard/WorkspaceUI";
import { supabase } from "@/integrations/supabase/client";
import { timeAgo } from "@/lib/relativeTime";
import { countSpokenWords } from "../../../supabase/functions/_shared/narrationPerformance";
import { whiteboardCameraOptions, whiteboardMotion } from "./whiteboardMotion";
import { getWhiteboardStyle } from "./whiteboardStyles.mjs";
import { whiteboardTransitions, whiteboardTransitionMode } from "./whiteboardTransitions.mjs";
import { ProjectThumbnail } from "@/components/projects/ProjectThumbnail";
import { projectArtwork } from "@/components/projects/projectArt";
import type { PreviewCandidate } from "@/components/projects/projectThumbnail";
import ProductionProgress from "./ProductionProgress";
import { durationLabel } from "./VideoDurationPicker";
import { exportProductionProgress } from "./productionProgress";
import { retrySummary, sceneStatus, videoStateLabel, type VideoRecord } from "./projectVideo";

const pacingNames: Record<string, string> = { adaptive: "Automatic", very_fast: "Very fast", fast: "Fast", balanced: "Balanced", relaxed: "Relaxed", cinematic: "Cinematic" };
const hostNames: Record<string, string> = { studio: "Studio presenter", finance: "Finance storyteller", none: "No host" };
const Mark = ({ done, label }: { done: boolean; label: string }) => <span className={`relative inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${done ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}>{done ? <Check size={11} aria-hidden /> : <Minus size={11} aria-hidden />}{label}<span className="sr-only">{done ? " saved" : " not saved yet"}</span></span>;

/** Everything saved for one project video: the film (or a placeholder), its manuscript, scene guides, settings and what a retry keeps. */
export default function ProjectVideoDetails({ video, format, formatName, expected, voiceName, previews, open, onOpenChange, onOpenInEditor, onRetry, managing, busyReason }: {
  video: VideoRecord; previews?: PreviewCandidate[]; format: string; formatName: string; expected: number; voiceName?: string; open: boolean;
  onOpenChange: (open: boolean) => void; onOpenInEditor: () => void; onRetry?: () => void; managing?: boolean; busyReason?: string;
}) {
  const hint = useId();
  const [film, setFilm] = useState("");
  const fallback = projectArtwork({ category: "explainer", project_type: format });
  const transition = whiteboardTransitionMode(video.whiteboard_transition);
  const motion = whiteboardMotion(video.whiteboard_motion);
  const finished = video.state === "done" && !!video.output_path;
  useEffect(() => {
    let live = true;
    setFilm("");
    if (!open || !video.output_path) return;
    void supabase.storage.from("film-media").createSignedUrl(video.output_path, 3600).then(({ data }) => { if (live && data?.signedUrl) setFilm(data.signedUrl); });
    return () => { live = false; };
  }, [open, video.output_path]);
  const scenes = video.scenes ?? [];
  const words = scenes.reduce((total, scene) => total + (scene.direction?.sound === "silence" ? 0 : countSpokenWords(scene.line ?? "")), 0);
  const captions = video.caption_config?.enabled ? (video.caption_config.burnIn ? "On, shown in the video" : "On, as closed captions") : "Off";
  const watermark = video.watermark_config ? (video.watermark_config.enabled === false ? "Off" : video.watermark_config.text || "On") : "Standard";
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
      <DialogHeader><DialogTitle>Video details</DialogTitle><DialogDescription>{video.topic} · started {timeAgo(video.created_at)}</DialogDescription></DialogHeader>
      <div className="space-y-5">
        {finished && film ? <AdaptiveVideo src={film} poster={previews?.find(item=>item.kind==="image")?.url ?? fallback} controls aria-label="Finished video" className="aspect-video w-full rounded-xl bg-black" />
          : <div className="explainer-monitor" role="img" aria-label="Video placeholder"><ProjectThumbnail className="mb-2 aspect-video w-48 rounded-md" fallback={fallback} candidates={previews} /><h4>{finished ? "Loading your video…" : video.state === "attention" ? "This video is paused" : "This video is still being made"}</h4><p>{finished ? "" : "The finished film appears here. Everything saved so far is listed below."}</p></div>}
        <div className="flex flex-wrap items-center gap-2"><Pill tone={finished ? "ok" : video.state === "attention" ? "warn" : "iris"}>{videoStateLabel(video)}</Pill>
          <Button disabled={!!busyReason} aria-describedby={busyReason ? hint : undefined} onClick={onOpenInEditor}><PencilLine size={15} />Open in editor</Button>
          {video.state === "attention" && onRetry && <Button variant="outline" disabled={managing} aria-describedby={managing ? hint : undefined} onClick={onRetry}>Retry</Button>}
          {(managing || busyReason) && <p id={hint} className="basis-full text-xs text-muted-foreground">{busyReason ?? "Wait for the current video action to finish."}</p>}</div>
        {!finished && <section className="space-y-2 rounded-xl border border-border p-4" aria-label="Production status">
          <ProductionProgress {...exportProductionProgress({ ...video, format }, expected)} status={video.state === "attention" ? "Paused — saved work is kept." : video.state === "queued" ? "Waiting for a production worker" : video.progress} />
          {video.state === "attention" && <><h4 className="text-sm font-semibold">Why it stopped</h4><p className="text-sm text-muted-foreground">{video.error || video.progress || "The video stopped before it finished."}</p><p className="text-sm">{retrySummary({ ...video, format }, expected)}</p></>}
        </section>}
        <section aria-label="Settings used" className="space-y-2"><h4 className="font-semibold">Settings used</h4>
          <div className="grid gap-x-6 sm:grid-cols-2">
            <Kv label="Title">{video.topic}</Kv><Kv label="Type">{formatName}</Kv><Kv label="Length">{durationLabel(video.seconds)}</Kv>
            <Kv label="Visual pacing">{pacingNames[video.pacing || "adaptive"] ?? video.pacing}</Kv>
            {format === "whiteboard" && <>
              <Kv label="Drawing hand">{video.drawing_hand || "white"}</Kv>
              <Kv label="Image type">{getWhiteboardStyle(video.whiteboard_style).name}</Kv>
              <Kv label="Scene transitions">{video.whiteboard_transition == null ? "Classic transitions" : transition === "auto" ? "Auto — varied mix" : whiteboardTransitions[transition].name}</Kv>
              <Kv label="Board camera">{whiteboardCameraOptions[motion.camera]}</Kv>
              <Kv label="Object entrances">{motion.floatObjects ? "Float and bounce" : "Draw in place"}</Kv>
            </>}
            {format === "data" && <Kv label="Animation look">{video.data_look || "mixed"}</Kv>}
            <Kv label="Presenter mode">{video.presenter_mode === "illustrated_host" ? "Illustrated host" : "Voice only"}</Kv>
            {video.presenter_mode === "illustrated_host" && <Kv label="Host">{hostNames[video.host || "none"] ?? video.host}</Kv>}
            <Kv label="Narrator voice">{voiceName || (video.voice === "eleven_default" || !video.voice ? "Default narrator" : "Custom narrator")}</Kv>
            <Kv label="Emotion">{video.voice_emotion || "neutral"}</Kv>
            <Kv label="Background music">{video.music_config?.enabled === false ? "Off" : "On"}</Kv>
            <Kv label="Captions">{captions}</Kv><Kv label="Watermark">{watermark}</Kv><Kv label="Resolution">{video.export_resolution === "4k" ? "4K" : "720p"}</Kv>
          </div>
          {video.prompt && <div><h5 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Prompt</h5><p className="whitespace-pre-wrap text-sm">{video.prompt}</p></div>}
          {video.music_brief && <div><h5 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Music brief</h5><p className="text-sm">{video.music_brief}</p></div>}
        </section>
        <section aria-label="Saved manuscript" className="space-y-2"><h4 className="font-semibold">Manuscript <span className="text-sm font-normal text-muted-foreground">· {scenes.length} scenes · {words} spoken words</span></h4>
          {scenes.length ? <ol className="relative max-h-80 space-y-2 overflow-y-auto pr-1">{scenes.map((scene, index) => <li key={index} className="explainer-manuscript-scene"><h5 className="text-sm font-medium"><span className="ws-mono text-primary">{pad2(index + 1)}</span> {scene.label || `Scene ${index + 1}`}</h5><p className="text-sm text-muted-foreground">{scene.direction?.sound === "silence" ? "Silent visual beat" : scene.line}</p></li>)}</ol>
            : <p className="text-sm text-muted-foreground">The manuscript appears once planning finishes.</p>}</section>
        <section aria-label="Saved scene visual guides" className="space-y-2"><h4 className="font-semibold">Scene visual guides</h4>
          {scenes.length ? <ol className="relative max-h-80 space-y-2 overflow-y-auto pr-1">{scenes.map((scene, index) => { const saved = sceneStatus(scene, format); return <li key={index} className="explainer-manuscript-scene"><div className="flex flex-wrap items-center justify-between gap-2"><h5 className="text-sm font-medium"><span className="ws-mono text-primary">{pad2(index + 1)}</span> {scene.label || `Scene ${index + 1}`}</h5><span className="flex flex-wrap gap-1"><Mark done={saved.picture} label="Picture" /><Mark done={saved.narration} label="Narration" /><Mark done={saved.clip} label="Clip" /></span></div><p className="text-sm text-muted-foreground">{scene.prompt}</p></li>; })}</ol>
            : <p className="text-sm text-muted-foreground">Scene guides appear once planning finishes.</p>}</section>
      </div>
    </DialogContent>
  </Dialog>;
}
