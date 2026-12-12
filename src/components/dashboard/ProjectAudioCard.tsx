import { useState } from "react";
import { Download, Loader2, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SoundtrackTrack } from "@/contexts/ProjectContext";

type Props = {
  track: SoundtrackTrack;
  kind: "Soundtrack" | "Voiceover";
  selected?: boolean;
  exported?: boolean;
  onToggle?: () => void;
  onRemove?: () => void;
};

const audioExtension = (value?: string) =>
  value?.split(/[?#]/)[0].match(/\.(wav|mp3|flac|ogg|m4a|aac|opus|webm)$/i)?.[1].toLowerCase();

export function audioFormat(track: SoundtrackTrack) {
  return track.format || audioExtension(track.storage_path) || audioExtension(track.url) || audioExtension(track.source_url);
}

export default function ProjectAudioCard({ track, kind, selected, exported, onToggle, onRemove }: Props) {
  const [measuredDuration, setMeasuredDuration] = useState<number>();
  const [downloading, setDownloading] = useState(false);
  const format = audioFormat(track);
  const duration = measuredDuration ?? track.duration;
  const ready = track.status === "done" && !!track.url;
  const download = async () => {
    if (!track.url) return;
    const filename = track.segment.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "track";
    const link = document.createElement("a");
    let objectUrl: string | undefined;
    setDownloading(true);
    try {
      const response = await fetch(track.url);
      if (!response.ok) throw new Error("Audio download failed");
      const blob = await response.blob();
      objectUrl = URL.createObjectURL(blob);
      link.href = objectUrl;
    } catch {
      // Some original provider URLs allow playback but block cross-origin reads.
      link.href = track.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    } finally {
      link.download = format ? `${filename}.${format}` : filename;
      link.click();
      if (objectUrl) {
        const url = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setDownloading(false);
    }
  };

  return (
    <article className="min-w-0 space-y-3 rounded-xl border border-border bg-background/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="break-words text-sm font-semibold">{track.segment}</h4>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="secondary">{kind}</Badge>
          {track.rehosted && <Badge variant="outline">Saved</Badge>}
          {exported && <Badge variant="outline">In last export</Badge>}
          {selected && <Badge variant="outline">Selected for Final cut</Badge>}
        </div>
      </div>
      {track.status === "generating" && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Generating audio…
        </p>
      )}
      {track.status === "error" && <p role="alert" className="text-sm text-destructive">{track.error || "Audio generation failed."}</p>}
      {ready && (
        <>
          <p className="text-xs text-muted-foreground">
            {[duration && Number.isFinite(duration) ? `${Number(duration.toFixed(1))}s` : "Duration unavailable", format?.toUpperCase() ?? "Audio"].join(" · ")}
          </p>
          <audio
            aria-label={`Play ${track.segment}`}
            className="h-10 w-full"
            controls
            preload="metadata"
            src={track.url}
            onLoadedMetadata={(event) => {
              const seconds = event.currentTarget.duration;
              if (Number.isFinite(seconds) && seconds > 0) setMeasuredDuration(seconds);
            }}
          />
        </>
      )}
      {track.prompt && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium">{kind === "Voiceover" ? "Narration text" : "Music prompt"}</summary>
          <p className="mt-2 whitespace-pre-wrap break-words">{track.prompt}</p>
        </details>
      )}
      {(ready || (onRemove && track.status !== "generating")) && (
        <div className="flex flex-wrap gap-2">
          {ready && (
            <Button variant="outline" size="sm" onClick={() => void download()} disabled={downloading} aria-label={`Download ${track.segment}`}>
              <Download className="mr-2 h-4 w-4" /> {downloading ? "Downloading…" : "Download"}
            </Button>
          )}
          {ready && onToggle && (
            <Button variant={selected ? "secondary" : "outline"} size="sm" onClick={onToggle}>
              {selected ? "Remove from Final cut" : "Add to Final cut"}
            </Button>
          )}
          {onRemove && track.status !== "generating" && (
            <Button variant="ghost" size="icon" onClick={onRemove} aria-label={`Remove ${track.segment} from project`}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
