import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { videoExportSpeeds, type SpeedExportSource } from "../../../supabase/functions/_shared/videoExportSpeed";

export type VideoSpeedExport = SpeedExportSource & {
  downloadOriginal: () => void;
  downloadSubtitles?: () => void;
  subtitlesAtRate?: (rate: number) => string;
  originalDisabled?: boolean;
};

type Pending = { rate: number; receipt: string };
type Ready = { rate: number; video: string; subtitles?: string; expires: number };
type RequestResult = { receipt?: string; video?: string; subtitles?: string; pending?: boolean; error?: string };

const POLL_INTERVAL = 5000;
const storageKey = ({ kind, id }: SpeedExportSource) => `genvast:video-speed:${kind}:${id}`;
const label = (rate: number) => `${rate}×`;

function savedRequest(key: string): Pending | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    return typeof value?.receipt === "string" && videoExportSpeeds.some(rate => Number(rate) === value.rate) ? value : null;
  } catch { return null; }
}

function saveRequest(key: string, pending: Pending | null) {
  try {
    if (pending) localStorage.setItem(key, JSON.stringify(pending));
    else localStorage.removeItem(key);
  } catch { /* Exports continue when browser storage is disabled. */ }
}

class ExportRequestError extends Error {
  constructor(message: string, readonly retryable: boolean) { super(message); }
}

async function requestExport(source: SpeedExportSource, rate: number, receipt?: string, signal?: AbortSignal): Promise<RequestResult> {
  const { data, error } = await supabase.functions.invoke<RequestResult>("video-speed-export",
    { body: { kind: source.kind, id: source.id, rate, ...(receipt ? { receipt } : {}) }, signal });
  if (error || data?.error) {
    const detail = await error?.context?.json?.().catch(() => null);
    const status = error?.context?.status;
    throw new ExportRequestError(detail?.error ?? data?.error ?? "Could not reach the speed export service.", !status || status >= 500);
  }
  return data ?? {};
}

export function VideoSpeedDownload({ source, rate }: { source: VideoSpeedExport; rate: number }) {
  const { kind, id } = source;
  const key = storageKey(source);
  const [pending, setPending] = useState(() => savedRequest(key));
  const [starting, setStarting] = useState(false);
  const [ready, setReady] = useState<Ready>();
  const [error, setError] = useState("");
  const submitting = useRef(false);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => setReady(undefined), Math.max(0, ready.expires - Date.now()));
    return () => window.clearTimeout(timer);
  }, [ready]);

  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let timer: number;
    const poll = async () => {
      try {
        const result = await requestExport({ kind, id }, pending.rate, pending.receipt, controller.signal);
        if (controller.signal.aborted) return;
        if (result.video) {
          setReady({ rate: pending.rate, video: result.video, subtitles: result.subtitles, expires: Date.now() + 14 * 60_000 });
          setPending(null);
          saveRequest(key, null);
          setError("");
          return;
        }
        setError("");
      } catch (cause) {
        if (controller.signal.aborted) return;
        if (cause instanceof ExportRequestError && !cause.retryable) {
          setError(cause.message);
          setPending(null);
          saveRequest(key, null);
          return;
        }
        setError("Reconnecting to the export service…");
      }
      timer = window.setTimeout(poll, POLL_INTERVAL);
    };
    timer = window.setTimeout(poll, POLL_INTERVAL);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [pending, kind, id, key]);

  async function download() {
    if (rate === 1) { source.downloadOriginal(); return; }
    if (pending || submitting.current) return;
    submitting.current = true;
    setStarting(true);
    setReady(undefined);
    setError("");
    try {
      const result = await requestExport(source, rate);
      if (result.video) {
        setReady({ rate, video: result.video, subtitles: result.subtitles, expires: Date.now() + 14 * 60_000 });
      } else if (result.receipt) {
        const next = { rate, receipt: result.receipt };
        saveRequest(key, next);
        setPending(next);
      } else {
        throw new Error("The speed export could not be started.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The speed export could not be started.");
    } finally {
      submitting.current = false;
      setStarting(false);
    }
  }

  const available = ready && ready.expires > Date.now() ? ready : undefined;
  const current = available?.rate === rate ? available : undefined;
  const generatedSrt = (rate === 1 || current) ? source.subtitlesAtRate?.(rate) : undefined;
  return <div className="flex flex-wrap items-center gap-2" aria-label="Video export">
    {current ? <>
      <Button size="sm" asChild><a href={current.video}>Download MP4 at {label(rate)}</a></Button>
      {(current.subtitles || generatedSrt) && <Button size="sm" variant="outline" asChild><a href={current.subtitles || generatedSrt} download={`subtitles-${rate}x.srt`}>Download SRT at {label(rate)}</a></Button>}
    </> : <Button type="button" size="sm" onClick={() => void download()} disabled={rate === 1 ? source.originalDisabled : starting || !!pending}>
      {rate === 1 ? "Download MP4" : `Export MP4 at ${label(rate)}`}
    </Button>}
    {rate === 1 && generatedSrt && <Button size="sm" variant="outline" asChild><a href={generatedSrt} download="subtitles.srt">Download SRT</a></Button>}
    {rate === 1 && source.downloadSubtitles && <Button type="button" size="sm" variant="outline" onClick={source.downloadSubtitles}>Download SRT</Button>}
    {(starting || pending) && <span role="status" className="text-xs text-muted-foreground">Preparing {label(pending?.rate ?? rate)} export…</span>}
    {available && available.rate !== rate && <Button size="sm" variant="link" asChild><a href={available.video}>Download prepared {label(available.rate)} MP4</a></Button>}
    {error && <span role={pending ? "status" : "alert"} className="text-xs text-muted-foreground">{error}</span>}
  </div>;
}
