import { useEffect, useState } from "react";
import { toSrt, toVtt, type CaptionCue } from "./closedCaptions";

/** Place inside a <video>: adds a captions track the viewer can switch on or off with the player's CC control. */
export function CaptionTrack({ cues }: { cues: CaptionCue[] }) {
  const [src, setSrc] = useState("");
  const vtt = toVtt(cues);
  useEffect(() => {
    if (typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [vtt]);
  return src ? <track kind="captions" label="Captions" default src={src} /> : null;
}

export function CaptionDownload({ cues, name = "captions" }: { cues: CaptionCue[]; name?: string }) {
  return <a className="text-sm underline" download={`${name}.srt`} href={"data:text/plain;charset=utf-8," + encodeURIComponent(toSrt(cues))}>Download captions (SRT)</a>;
}

export function ClosedCaptionToggle({ checked, onChange, disabled, note }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; note?: string }) {
  return <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4 text-sm">
    <input type="checkbox" className="mt-1" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    <span><span className="block font-medium">Closed captions</span>
      <span className="mt-1 block text-xs text-muted-foreground">{note ?? "Viewers can switch captions on or off in the film player, and you can download them as an SRT file."}</span></span>
  </label>;
}
