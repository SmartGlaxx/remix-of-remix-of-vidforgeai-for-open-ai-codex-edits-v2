import AdaptiveVideo from "@/components/common/VideoViewport";
import { EmotionSelect } from "./VoiceSettings";
import { normalizeNarrationEmotion, type NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";
import { useMemo, useRef, useState } from "react";
import { Download, Music2, RefreshCw, RotateCcw } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { ESTIMATED_COST } from "../../../supabase/functions/character-animation/contract";
import { ACTIVE_TAKE_STATES, type FilmTake } from "../../../supabase/functions/_shared/filmEditing";

export type EditableFilmShot = {
  id: string;
  index: number;
  chapter: number;
  duration: number;
  line: string;
  purpose: string;
  state: string;
  video_path?: string | null;
  video_url?: string | null;
  image_url?: string | null;
  board_start_path?: string | null;
  direction?: { still_motion?: string; emotion?: NarrationEmotion; scene_audio?: { path: string; seconds: number }; scene_render?: {video_path?:string} } | null;
};
export type EditableFilm = {
  id: string;
  state: string;
  music_path?: string | null;
  preparation?: { style?: string; camera_mode?: string | null; scene_narration?: boolean } | null;
};
export type EditableTake = FilmTake & { video_url?: string | null; audio_url?: string | null };

type RetakeRequest = { shotId: string; direction: string; requestId: string; emotion?: NarrationEmotion };
const activeStates: string[] = [...ACTIVE_TAKE_STATES];

export default function CharacterFilmEditor({ owner, film, shots, takes, onChanged, initialShotId }: {
  owner: string;
  film: EditableFilm;
  shots: EditableFilmShot[];
  takes: EditableTake[];
  onChanged: () => void;
  initialShotId?:string;
}) {
  const [view, setView] = useState<"both" | "videos" | "images">("both");
  const isStill = (item: EditableFilmShot) => Boolean(item.direction?.still_motion);
  const hasImages = shots.some(isStill);
  const editableShots = useMemo(() => shots.filter(item => isStill(item) ? view !== "videos" && !!item.board_start_path : view !== "images" && !!item.video_path), [shots, view]);
  const [selected, setSelected] = useState(()=>Math.max(0,editableShots.findIndex(item=>item.id===initialShotId)));
  const [instruction, setInstruction] = useState("");
  const [delivery,setDelivery] = useState<{ shotId:string; emotion:NarrationEmotion }>();
  const [music, setMusic] = useState<File | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [retake, setRetake] = useState<RetakeRequest>();
  const musicInput = useRef<HTMLInputElement>(null);
  const shot = editableShots[Math.min(selected, Math.max(0, editableShots.length - 1))];
  const shotTakes = takes.filter(take => take.shot_id === shot?.id);
  const candidate = shotTakes.find(take => take.state === "candidate" && take.video_url);
  const active = shotTakes.find(take => activeStates.includes(take.state));
  const failed = shotTakes.find(take => ["failed", "save_failed"].includes(take.state));
  const accepted = shotTakes.filter(take => ["current", "archived"].includes(take.state) && take.video_url);
  const ready = film.state === "ready";
  const still = !!shot && isStill(shot);
  const emotion = delivery?.shotId === shot?.id ? delivery?.emotion ?? "neutral" : normalizeNarrationEmotion(shot?.direction?.emotion);
  const canRetakeNarration = film.preparation?.scene_narration && !!shot?.direction?.scene_audio && !!shot.line.trim();
  const canRetake = !still && ready && !active && !candidate && !failed && !film.preparation?.camera_mode && film.preparation?.style !== "talking";

  async function action(body: Record<string, unknown>, message: string) {
    setBusy(message); setError("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("character-film", { body });
      const detail = await invokeError?.context?.json?.().catch(() => null);
      if (invokeError || data?.error) throw new Error(detail?.error ?? data?.error ?? invokeError?.message ?? "The edit could not be saved.");
      onChanged();
      return true;
    } catch (cause) {
      onChanged();
      setError(cause instanceof Error ? cause.message : "The edit could not be saved.");
      return false;
    } finally { setBusy(""); }
  }

  async function confirmRetake() {
    if (!retake) return;
    const ok = await action({
      action: "start_retake", shot_id: retake.shotId, request_id: retake.requestId,
      direction: retake.direction, ...(retake.emotion && {emotion:retake.emotion}), confirm_paid: true,
    }, "Starting replacement");
    if (ok) { setRetake(undefined); setInstruction(""); }
  }

  async function addMusic() {
    if (!music) return;
    setBusy("Uploading music"); setError("");
    try {
      if (music.size > 30_000_000) throw new Error("Choose a music file under 30 MB.");
      const ext = music.name.split(".").pop()?.toLowerCase();
      if (!ext || !["mp3", "wav", "m4a"].includes(ext)) throw new Error("Choose MP3, WAV, or M4A music.");
      const path = `${owner}/${film.id}/music-${crypto.randomUUID()}.${ext}`;
      const mime = { mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4" }[ext];
      const { error: uploadError } = await supabase.storage.from("film-media").upload(path, music, { contentType: mime });
      if (uploadError) throw uploadError;
      const ok = await action({ action: "music", id: film.id, path }, "Adding music");
      if (ok) { setMusic(null); if (musicInput.current) musicInput.current.value = ""; }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Music could not be added.");
    } finally { setBusy(""); }
  }

  async function download(take: EditableTake) {
    if (!take.video_url) return;
    setBusy("Downloading take"); setError("");
    try {
      const response = await fetch(take.video_url);
      if (!response.ok) throw new Error("Could not download this take.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url; link.download = `shot-${(shot?.index ?? 0) + 1}-take-${take.id}.mp4`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Download failed."); }
    finally { setBusy(""); }
  }

  return <section aria-label="Edit scenes and music" className="space-y-5 border-t pt-5">
    <div><h3 className="text-lg font-semibold">Edit scenes &amp; music</h3><p className="text-sm text-muted-foreground">Your current film stays available while replacements render or a new music mix is assembled.</p></div>
    {!ready && <p role="status" className="text-sm text-muted-foreground">Updating the film from saved clips. Editing will reopen when it finishes.</p>}
    {film.preparation?.camera_mode && <p className="text-sm text-muted-foreground">This legacy chained film supports music changes; scene retakes stay disabled to protect its saved frame continuity.</p>}
    {film.preparation?.style === "mixed" && <p className="text-sm text-muted-foreground">Video scenes can be retaken. Image scenes show the saved illustration with its narration timing.</p>}
    {hasImages && <div className="flex gap-2" role="group" aria-label="Show scenes">{([["both","Both"],["videos","Videos"],["images","Images"]] as const).map(([key,label]) => <Button key={key} size="sm" variant={view === key ? "default" : "outline"} aria-pressed={view === key} onClick={() => { setView(key); setSelected(0); }}>{label}</Button>)}</div>}
    {editableShots.length === 0 && <p className="text-sm text-muted-foreground">No scenes match this filter.</p>}
    {editableShots.length > 0 && <>
      <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto rounded-xl border bg-muted/20 p-2 sm:grid-cols-3" role="group" aria-label="Editable scenes">
        {editableShots.map((item, index) => <button type="button" key={item.id} aria-pressed={shot?.id === item.id} onClick={() => setSelected(index)} className="rounded-lg border bg-background p-2 text-left text-sm transition hover:border-primary/60 aria-pressed:border-primary aria-pressed:bg-primary/10">
          <span className="block font-medium">Scene {item.index + 1} · {isStill(item) ? "Image" : "Video"} · {item.duration}s</span><span className="line-clamp-1 text-xs text-muted-foreground">{item.purpose || item.line}</span>
        </button>)}
      </div>
      {shot && <div className="space-y-4">
        <p className="text-sm text-muted-foreground">Chapter {shot.chapter + 1} · “{shot.line}”</p>
        <div className={candidate ? "grid gap-3 sm:grid-cols-2" : ""}>
          <div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">In the film</p>{still ? (shot.image_url ? <img src={shot.image_url} alt={`Image scene ${shot.index + 1}`} className="aspect-video w-full rounded-lg bg-muted object-contain" /> : <p className="text-sm">The saved image is unavailable.</p>) : shot.video_url ? <AdaptiveVideo key={shot.video_url} src={shot.video_url} controls playsInline className="aspect-video w-full rounded-lg bg-muted" aria-label={`Current scene ${shot.index + 1}`} /> : <p className="text-sm">The saved clip is unavailable.</p>}</div>
          {candidate && <div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-primary">Replacement to review</p><AdaptiveVideo key={candidate.video_url!} src={candidate.video_url!} controls playsInline className="aspect-video w-full rounded-lg bg-muted" aria-label={`Replacement scene ${shot.index + 1}`} />{candidate.narration?.tone_only && candidate.audio_url && <audio src={candidate.audio_url} controls aria-label="Replacement narration" className="mt-2 w-full" />}</div>}
        </div>
        {active && <p role="status" className="text-sm">Creating the replacement ({active.state}). The original remains in the film.</p>}
        {failed && <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{failed.error ?? "The replacement did not finish. The original is unchanged."}</p><div className="flex flex-wrap gap-2">{failed.state === "save_failed" && <Button disabled={!!busy || !ready} onClick={() => void action({ action: "retry_take", take_id: failed.id }, "Retrying saved replacement")}>Retry saving replacement · no new render</Button>}<Button variant="outline" disabled={!!busy || !ready} onClick={() => void action({ action: "discard_take", take_id: failed.id }, "Discarding failed replacement")}>Discard failed replacement</Button></div></div>}
        {candidate ? <div className="flex flex-wrap gap-2"><Button disabled={!!busy || !ready} onClick={() => void action({ action: "accept_take", take_id: candidate.id }, "Accepting replacement")}>Use replacement in film</Button><Button variant="outline" disabled={!!busy || !ready} onClick={() => void action({ action: "discard_take", take_id: candidate.id }, "Discarding replacement")}>Discard replacement</Button></div> : !still && !active && !failed && <div className="space-y-2">
          <label className="block text-sm font-medium">Direction for the replacement<Input value={instruction} maxLength={600} disabled={!!busy} onChange={event => setInstruction(event.target.value)} placeholder="Change the action, framing, or visual treatment…" /></label>
          <Button variant="outline" disabled={!canRetake || !!busy} onClick={() => setRetake({ shotId: shot.id, direction: instruction.trim(), requestId: crypto.randomUUID() })}><RefreshCw className="mr-2 h-4 w-4" />Regenerate this scene · about US${ESTIMATED_COST.toFixed(2)}</Button>
          <p className="text-xs text-muted-foreground">A new video render is charged separately. Narration, scene order, timing, and the current take stay saved.</p>
        </div>}
        {canRetakeNarration && !active && !candidate && !failed && <div className="space-y-2 border-t pt-3">
          <EmotionSelect value={emotion} onChange={emotion=>setDelivery({shotId:shot.id,emotion})} disabled={!ready || !!busy} />
          <Button variant="outline" disabled={!ready || !!busy}
            onClick={() => setRetake({shotId:shot.id,direction:"",requestId:crypto.randomUUID(),emotion})}>Regenerate narration</Button>
        </div>}
        {accepted.length > 0 && <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm">Saved takes ({accepted.length})</summary><div className="mt-3 space-y-3">{accepted.map(take => <div key={take.id} className="space-y-2 rounded-lg bg-muted/20 p-2"><div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span>{take.state === "current" ? "Current take" : "Earlier take"} · {new Date(take.created_at).toLocaleString()}</span><div className="flex flex-wrap gap-2"><Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void download(take)}><Download className="mr-1 h-3 w-3" />Download</Button>{take.state === "archived" && <Button size="sm" variant="outline" disabled={!!busy || !ready || !!active || !!candidate} onClick={() => void action({ action: "restore_take", take_id: take.id }, "Restoring earlier take")}><RotateCcw className="mr-1 h-3 w-3" />Restore without rendering</Button>}</div></div><AdaptiveVideo src={take.video_url!} controls playsInline preload="none" className="aspect-video w-full rounded bg-muted" aria-label={`Saved take from ${new Date(take.created_at).toLocaleString()}`} /></div>)}</div></details>}
      </div>}
    </>}
    <div className="space-y-2 rounded-xl border bg-muted/20 p-3"><h4 className="flex items-center gap-2 font-medium"><Music2 className="h-4 w-4" />Background music</h4><p className="text-xs text-muted-foreground">Upload your own MP3, WAV, or M4A (30 MB maximum). Music plays softly beneath narration.</p>
      <input ref={musicInput} aria-label="Character film music file" type="file" accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/mp4" disabled={!!busy} onChange={event => setMusic(event.target.files?.[0] ?? null)} />
      <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!ready || !!busy || !music} onClick={() => void addMusic()}>{film.music_path ? "Replace music" : "Add music to film"}</Button>{film.music_path && <Button variant="ghost" disabled={!ready || !!busy} onClick={() => void action({ action: "music", id: film.id, path: null }, "Removing music")}>Remove music</Button>}</div>
      {film.music_path && <p className="text-xs text-primary">Music added · {film.music_path.split("/").pop()}</p>}
    </div>
    {busy && <p role="status" className="text-sm text-muted-foreground">{busy}…</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <AlertDialog open={!!retake} onOpenChange={open => { if (!open && !busy) setRetake(undefined); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{retake?.emotion ? "Record replacement narration?" : "Render a paid replacement?"}</AlertDialogTitle>
          <AlertDialogDescription>
            {retake?.emotion ? "Uses narration credits to record the same words with the selected delivery. You can listen before replacing the scene narration."
              : `This submits one new video render, estimated at US$${ESTIMATED_COST.toFixed(2)}. Your current scene and finished film stay saved while you review the replacement.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={!!busy}>Keep current scene</AlertDialogCancel>
          <AlertDialogAction disabled={!!busy} onClick={event => { event.preventDefault(); void confirmRetake(); }}>
            {retake?.emotion ? "Confirm narration retake" : `Confirm paid retake · US$${ESTIMATED_COST.toFixed(2)}`}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}
