import { WatermarkOverlay } from "@/components/common/WatermarkSettings";
import type { WatermarkConfig } from "@/types/watermark";
import PlaybackControls from "./PlaybackControls";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Download, ExternalLink, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VideoViewport, applyPlaybackSpeed, useVideoSpeed, VideoSpeedSelect } from "@/components/common/VideoViewport";

import { VideoSpeedDownload } from "@/components/common/VideoSpeedDownload";

type Props = { exportProjectId?: string; watermark?: WatermarkConfig; aspectRatio?: "16:9" | "9:16"; dockContent?: ReactNode; videoUrl: string; shot?: number; take?: number; saved: boolean; label?: string; poster?: string; director?: boolean; active?: boolean };

export default function StudioClipPlayer({ videoUrl, exportProjectId, shot, take, saved, label, poster, director = false, active = true, dockContent, watermark, aspectRatio = "16:9" }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [speed, setSpeed] = useVideoSpeed(videoRef, videoUrl);
  const [playbackFailed, setPlaybackFailed] = useState(false);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  useEffect(() => { if (!active && videoRef.current && !videoRef.current.paused) videoRef.current.pause(); }, [active]);
  useEffect(() => { setCurrentTime(0); setDuration(0); setPlaying(false); setPlaybackFailed(false); }, [videoUrl]);
  const updateDuration = () => { const value = videoRef.current?.duration; setDuration(value && Number.isFinite(value) ? value : 0); };
  const actions = (
      <div className={`flex flex-wrap gap-2 ${director ? "director-download-links" : ""}`}>
        {!exportProjectId && <Button asChild variant="outline" size="sm">
          <a href={videoUrl} target="_blank" rel="noreferrer" download><Download className="w-4 h-4" /> Download</a>
        </Button>}
        <Button asChild variant="ghost" size="sm">
          <a href={videoUrl} target="_blank" rel="noreferrer"><ExternalLink className="w-4 h-4" /> Open video in new tab</a>
        </Button>
        {playbackFailed && <Button variant="outline" size="sm" onClick={() => {
          setPlaybackFailed(false);
          videoRef.current?.load();
        }}><RotateCcw className="w-4 h-4" /> Retry playback</Button>}
      </div>
  );
  return (
    <>
      <VideoViewport label={label ?? `Shot ${shot}`} active={active} playbackControls={exportProjectId ? <>
        <VideoSpeedSelect rate={speed} onChange={setSpeed} />
        <VideoSpeedDownload key={videoUrl} rate={speed} source={{ kind: "director", id: exportProjectId, downloadOriginal: () => { const link = document.createElement("a"); link.href = videoUrl; link.download = ""; link.target = "_blank"; link.rel = "noreferrer"; link.click(); } }} />
      </> : undefined}>
      <div className={director ? "director-player" : watermark ? "relative mx-auto [container-type:inline-size]" : undefined}
        style={watermark && aspectRatio === "9:16" && !director ? { maxWidth: 260 } : undefined}>
      {director && poster && <img className="player-glass-backdrop" src={poster} aria-hidden="true" alt="" />}
      <video ref={videoRef} aria-label={label ?? `Shot ${shot}${take ? ` take ${take}` : ""}`} src={videoUrl} poster={poster} controls={!director} playsInline preload="metadata"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
        onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime || 0)}
        onLoadedMetadata={event => { applyPlaybackSpeed(event.currentTarget, speed); updateDuration(); }} onDurationChange={updateDuration}
        onVolumeChange={() => setVolume(videoRef.current?.muted ? 0 : videoRef.current?.volume ?? 1)}
        onError={() => setPlaybackFailed(true)} onLoadedData={() => setPlaybackFailed(false)}
        className={director ? "director-video-surface" : "w-full rounded-lg bg-muted"}
        style={!director ? { aspectRatio: aspectRatio.replace(":", "/") } : undefined} />
      {watermark && <WatermarkOverlay watermark={watermark} />}
      {director && <PlaybackControls videoRef={videoRef} playing={playing} currentTime={currentTime} duration={duration} volume={volume} onPlaybackError={() => setPlaybackFailed(true)} summary={`Take ${take}`}>{actions}{dockContent}</PlaybackControls>}
      </div>
      </VideoViewport>
      {!saved && <p role="status" className="text-sm text-muted-foreground">Could not save this clip to app storage. The original video link is still available.</p>}
      {playbackFailed && (
        <div role="alert" className="flex items-start gap-2 text-sm text-destructive">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>This video could not load. Retry playback or open it in a new tab.</span>
        </div>
      )}

      {!director && actions}
    </>
  );
}