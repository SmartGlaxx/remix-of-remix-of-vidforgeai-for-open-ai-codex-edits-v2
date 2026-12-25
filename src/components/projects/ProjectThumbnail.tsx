import { useEffect, useRef, useState } from "react";
import type { PreviewCandidate } from "./projectThumbnail";

type Props = { fallback: string; candidates?: PreviewCandidate[]; className?: string };

/** Historical videos with no stored still use one seek, and only near the viewport. */
function seekPreview(url: string, resolve: (frame?: string) => void) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.crossOrigin = "anonymous";
  const done = (frame?: string) => { clean(); resolve(frame); };
  const timer = window.setTimeout(() => done(), 8_000);
  function clean() {
    window.clearTimeout(timer);
    video.onseeked = video.onloadedmetadata = video.onerror = null;
    video.removeAttribute("src");
    video.load();
  }
  video.onerror = () => done();
  video.onloadedmetadata = () => {
    if (!Number.isFinite(video.duration) || video.duration <= 0) return done();
    video.currentTime = Math.min(10, video.duration * .3);
  };
  video.onseeked = () => {
    try {
      if (!video.videoWidth) return done();
      const canvas = document.createElement("canvas");
      canvas.width = Math.min(480, video.videoWidth);
      canvas.height = Math.max(1, Math.round(video.videoHeight * canvas.width / video.videoWidth));
      const ctx = canvas.getContext("2d");
      if (!ctx) return done();
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      done(canvas.toDataURL("image/jpeg", .8));
    } catch { done(); }
  };
  video.src = url;
  return clean;
}

function Thumbnail({ fallback, candidates = [], className }: Props) {
  const [index, setIndex] = useState(0);
  const [frame, setFrame] = useState("");
  const image = useRef<HTMLImageElement>(null);
  const candidate = candidates[index];
  useEffect(() => {
    if (candidate?.kind !== "video" || !image.current || typeof IntersectionObserver === "undefined") return;
    let cancel: (() => void) | undefined;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      cancel = seekPreview(candidate.url, result => {
        if (result) setFrame(result); else setIndex(current => current + 1);
      });
    }, { rootMargin: "120px" });
    observer.observe(image.current);
    return () => { observer.disconnect(); cancel?.(); };
  }, [candidate?.kind, candidate?.url]);
  return <img ref={image} src={candidate?.kind === "image" ? candidate.url : frame || fallback} alt="" loading="lazy" decoding="async"
    referrerPolicy="no-referrer" className={`object-cover ${className ?? ""}`}
    onError={candidate && (candidate.kind === "image" || frame) ? () => { setFrame(""); setIndex(current => current + 1); } : undefined} />;
}

export function ProjectThumbnail(props: Props) {
  return <Thumbnail key={JSON.stringify(props.candidates ?? [])} {...props} />;
}
