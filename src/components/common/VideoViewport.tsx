import { forwardRef, useEffect, useLayoutEffect, useId, useRef, useState, type ReactNode, type VideoHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Mode = "normal" | "wide" | "popout";
const claimEvent = "video-viewport-claim";

/** Keeps the same media element mounted, including captions and custom controls. */
export function VideoViewport({ children, label = "Video", active = true }: { children: ReactNode; label?: string; active?: boolean }) {
  const id = useId();
  const anchor = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>("normal");
  const [past, setPast] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [suppressed, setSuppressed] = useState(false);
  const [height, setHeight] = useState(0);
  const [portalHost] = useState(() => document.createElement("div"));

  // Reparent the stable portal host, not the video: playback survives mode changes
  // and floating players escape scroll containers and CSS containment.
  useLayoutEffect(() => {
    (mode === "normal" ? anchor.current : document.body)?.appendChild(portalHost);
  }, [mode, portalHost]);
  useEffect(() => () => { portalHost.remove(); }, [portalHost]);

  useEffect(() => {
    if (!anchor.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      const above = entry.boundingClientRect.bottom <= 0 && entry.boundingClientRect.height > 0;
      setPast(above);
      if (entry.isIntersecting) setSuppressed(false);
    });
    observer.observe(anchor.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (mode !== "normal" || !surface.current) return;
    const measure = () => setHeight(surface.current?.getBoundingClientRect().height || 0);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(surface.current);
    return () => observer.disconnect();
  }, [mode]);
  useEffect(() => {
    const release = (event: Event) => {
      if ((event as CustomEvent).detail !== id) { setMode("normal"); setSuppressed(true); }
    };
    window.addEventListener(claimEvent, release);
    return () => window.removeEventListener(claimEvent, release);
  }, [id]);
  useEffect(() => {
    if (!active) { setMode("normal"); return; }
    if (past && playing && !suppressed && mode === "normal") {
      window.dispatchEvent(new CustomEvent(claimEvent, { detail: id }));
      setMode("popout");
    } else if (!past && mode === "popout" && !suppressed) setMode("normal");
  }, [active, past, playing, suppressed, mode, id]);
  const choose = (next: Mode) => {
    setSuppressed(true);
    if (next !== "normal") window.dispatchEvent(new CustomEvent(claimEvent, { detail: id }));
    setMode(next);
  };
  useEffect(() => {
    if (mode === "normal") return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setSuppressed(true); setMode("normal"); } };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [mode]);

  return <div ref={anchor} className="w-full" style={mode !== "normal" ? { height } : undefined}>
    {createPortal(<div ref={surface} role="region" aria-label={`${label} viewing options`} data-view-mode={mode}
      onPlayCapture={() => setPlaying(true)} onPauseCapture={() => setPlaying(false)} onEndedCapture={() => setPlaying(false)}
      className={cn("min-w-0", mode !== "normal" && "fixed z-[70] overflow-auto rounded-xl border border-border bg-card p-2 shadow-2xl [&_video]:!max-h-[70vh] [&_video]:!w-full [&_video]:!object-contain",
        mode === "popout" && "bottom-4 right-4 w-[min(360px,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)]",
        mode === "wide" && "left-1/2 top-1/2 w-[min(1200px,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] -translate-x-1/2 -translate-y-1/2")}>
      {children}
      <div className="flex flex-wrap justify-end gap-1 py-2" role="group" aria-label="Video size">
        <Button size="sm" variant={mode === "normal" ? "secondary" : "ghost"} aria-pressed={mode === "normal"} onClick={() => choose("normal")}>Normal size</Button>
        <Button size="sm" variant={mode === "wide" ? "secondary" : "ghost"} aria-pressed={mode === "wide"} onClick={() => choose("wide")}>Widescreen</Button>
        <Button size="sm" variant={mode === "popout" ? "secondary" : "ghost"} aria-pressed={mode === "popout"} onClick={() => choose("popout")}>Pop-out</Button>
      </div>
    </div>, portalHost)}
  </div>;
}

const AdaptiveVideo = forwardRef<HTMLVideoElement, VideoHTMLAttributes<HTMLVideoElement>>(function AdaptiveVideo(props, ref) {
  return <VideoViewport label={props["aria-label"] || "Video"}><video {...props} ref={ref} /></VideoViewport>;
});
export default AdaptiveVideo;