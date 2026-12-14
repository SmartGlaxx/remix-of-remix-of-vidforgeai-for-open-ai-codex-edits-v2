import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useProject } from "@/contexts/ProjectContext";
import { keyframeClips, type VisualDirectorPlan } from "../../../supabase/functions/_shared/visualDirector";
import { sequenceVideoUrl } from "./studioSequenceUtils";

type Frame = { path: string; url: string };
type Clip = { start: number; end: number; prompt: string; state: string; video?: string; error?: string };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const done = (s: string) => ["ready", "failed", "save_failed"].includes(s);

/** Visual Director flow: plan → chained keyframes → one clip per start/end pair → joined film. */
export default function StoryFramesPage() {
  const { scriptSections } = useProject();
  const [narration, setNarration] = useState(() => scriptSections.map((s) => s.text).join(" "));
  const [plan, setPlan] = useState<VisualDirectorPlan | null>(null);
  const [frames, setFrames] = useState<Record<number, Frame>>({});
  const [clips, setClips] = useState<Clip[]>([]);
  const [film, setFilm] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const framesRef = useRef(frames); framesRef.current = frames;

  async function call(name: string, body: unknown) {
    const { data, error } = await supabase.functions.invoke(name, { body });
    if (error || data?.error) {
      let msg = data?.error;
      try { msg ??= (await (error as any)?.context?.json())?.error; } catch { /* keep default */ }
      throw new Error([typeof msg === "string" ? msg : "Request failed", ...(data?.issues ?? [])].join(" · "));
    }
    return data;
  }
  async function run(label: string, task: () => Promise<void>) {
    setBusy(label); setError("");
    try { await task(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  }

  const makePlan = () => run("Planning the story…", async () => {
    const data = await call("visual-director", { action: "plan", narration });
    setPlan(data.plan); setFrames({}); setClips([]); setFilm("");
  });
  const makeFrames = () => run("Drawing pictures…", async () => {
    for (const shot of plan!.shots) {
      if (framesRef.current[shot.shot_index]) continue;
      setBusy(`Drawing picture ${shot.shot_index} of ${plan!.shots.length}…`);
      const source = shot.source_shot_index ? framesRef.current[shot.source_shot_index]?.path : undefined;
      const data = await call("visual-director", { action: "render_step", plan, shot: shot.shot_index, source_path: source });
      const next = { ...framesRef.current, [shot.shot_index]: { path: data.path, url: data.url } };
      framesRef.current = next; setFrames(next);
    }
  });
  const animate = () => run("Animating clips…", async () => {
    // Every clip has its own start and end picture, so all clips can render at once.
    const list: Clip[] = keyframeClips(plan!).map((c) => ({ ...c, state: "submitting" }));
    setClips(list);
    const jobs = await Promise.all(list.map(async (c, i) => {
      try {
        const data = await call("character-animation", { action: "submit", request_id: crypto.randomUUID(), image_path: frames[c.start].path,
          end_image_path: frames[c.end].path, prompt: c.prompt, duration: 5, audio_enabled: false });
        return data.job;
      } catch (e) { list[i] = { ...c, state: "failed", error: String(e) }; return null; }
    }));
    setClips([...list]);
    while (jobs.some((j, i) => j && !done(list[i].state))) {
      await wait(10000);
      await Promise.all(jobs.map(async (j, i) => {
        if (!j || done(list[i].state)) return;
        try { const { job } = await call("character-animation", { action: "status", id: j.id });
          list[i] = { ...list[i], state: job.state, video: job.video_url ?? undefined, error: job.error ?? undefined }; } catch { /* retry next poll */ }
      }));
      setClips([...list]);
    }
  });
  const join = () => run("Joining clips…", async () => {
    const ready = clips.filter((c) => c.video);
    const { job_id } = await call("studio-stitch", { action: "submit", video_clips: ready.map((c, i) => ({ url: c.video, shot_index: i })) });
    for (;;) {
      await wait(8000);
      const r = await call("studio-stitch", { action: "status", job_id });
      if (r.status === "COMPLETED") { setFilm(sequenceVideoUrl(r.output)); return; }
      if (["FAILED", "CANCELLED", "TIMED_OUT"].includes(r.status)) throw new Error("Joining the clips failed. Your clips are kept.");
    }
  });

  const allFrames = plan && plan.shots.every((s) => frames[s.shot_index]);
  const readyClips = clips.filter((c) => c.video).length;
  return (
    <div className="space-y-5">
      <div className="workspace-page-head"><div><h2>Story Frames</h2><p>The director plans every picture, each next picture is an edit of the one before, and every clip moves from one picture to the next.</p></div></div>
      <section className="workspace-card space-y-3">
        <h3 className="font-bold">1 · Narration</h3>
        <Textarea aria-label="Narration" rows={5} value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="A man walks to a table with a book. He sits and writes in it. He gets up and closes the book." />
        <Button onClick={makePlan} disabled={!!busy || !narration.trim()}>Plan the pictures</Button>
      </section>
      {busy && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />{busy}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {plan && <section className="workspace-card space-y-3">
        <div className="flex items-center justify-between gap-3"><h3 className="font-bold">2 · Picture plan · {plan.shots.length} pictures</h3>
          <Button onClick={makeFrames} disabled={!!busy || !!allFrames}>{Object.keys(frames).length ? "Continue drawing" : "Draw the pictures"}</Button></div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{plan.shots.map((s) => <article key={s.shot_index} className="rounded-xl border border-border p-3 text-sm space-y-2">
          <div className="aspect-video overflow-hidden rounded-lg bg-muted">{frames[s.shot_index] && <img src={frames[s.shot_index].url} alt={`Picture ${s.shot_index}`} className="h-full w-full object-cover" />}</div>
          <p className="font-semibold">Picture {s.shot_index} · {s.generation_mode === "edit_previous" ? `edit of picture ${s.source_shot_index}` : "new scene"}</p>
          <p className="text-muted-foreground">“{s.narration_line}”</p>
          <p><span className="font-medium">Motion:</span> {s.motion_direction}</p>
          <p><span className="font-medium">Position:</span> {s.delta_action.relative_distance}</p>
        </article>)}</div>
      </section>}
      {allFrames && <section className="workspace-card space-y-3">
        <div className="flex items-center justify-between gap-3"><h3 className="font-bold">3 · Clips · {keyframeClips(plan!).length}</h3>
          <Button onClick={animate} disabled={!!busy}>Animate clips</Button></div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{clips.map((c) => <article key={`${c.start}-${c.end}`} className="rounded-xl border border-border p-3 text-sm space-y-2">
          <p className="font-semibold">Picture {c.start} → {c.end} · {c.state}</p>
          {c.video ? <video src={c.video} controls className="w-full rounded-lg" /> : <div className="grid grid-cols-2 gap-2"><img src={frames[c.start].url} alt="Start" className="rounded" /><img src={frames[c.end].url} alt="End" className="rounded" /></div>}
          {c.error && <p className="text-destructive text-xs">{c.error}</p>}
        </article>)}</div>
        {readyClips >= 2 && <Button onClick={join} disabled={!!busy}>Join {readyClips} clips into a film</Button>}
      </section>}
      {film && <section className="workspace-card"><h3 className="font-bold mb-3">4 · Film</h3><video src={film} controls className="w-full rounded-lg" /></section>}
    </div>
  );
}
