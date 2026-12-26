import AdaptiveVideo from "@/components/common/VideoViewport";
import { useEffect, useRef, useState } from "react";
import type { NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";
import { Loader2, Shuffle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "react-router-dom";
import { ViralTitleDrawer } from "@/components/social/SocialReadinessPage";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { affectedPictureIds, regionFromDrag, type PictureRegion } from "../../../supabase/functions/visual-director/imageRevision";
import { useProject } from "@/contexts/ProjectContext";
import { keyframeClips, type VisualDirectorPlan } from "../../../supabase/functions/_shared/visualDirector";
import { countSpokenWords } from "../../../supabase/functions/_shared/narrationPerformance";
import { estimatedNarrationSeconds, formatNarrationDuration, MAX_NARRATION_SECONDS, MAX_NARRATION_WORDS, MIN_NARRATION_SECONDS, MIN_NARRATION_WORDS, targetWordCount } from "../../../supabase/functions/_shared/narrationDraft";
import { sequenceVideoUrl } from "./studioSequenceUtils";
import CharacterImageStylePicker from "@/components/explainer/CharacterImageStylePicker";
import StickFigureSettings from "@/components/explainer/StickFigureSettings";
import { defaultStickFigures, stickPresets, stickSettingsSignature, type StickFigures } from "../../../supabase/functions/_shared/stickFigures";
import { VoiceSettings } from "@/components/explainer/VoiceSettings";
import { characterImageStyle, type CharacterImageStyleId } from "../../../supabase/functions/_shared/characterImageStyles";
import { animationClipPrompt, animationStyle, animationVideoTypes, storyPictureStyle, type AnimationVideoType } from "../../../supabase/functions/_shared/animationVideoTypes";
import { clipAudioEnabled, needsNarration, type StoryAudioMode } from "./storyAudio";
import { CaptionDownload, CaptionTrack, ClosedCaptionToggle } from "@/components/explainer/ClosedCaptions";
import { spreadCues } from "@/components/explainer/closedCaptions";
import type { ProjectSlot } from "@/components/projects/storyProjects";
import ProductionProgress from "@/components/explainer/ProductionProgress";
import { clipProductionProgress } from "@/components/explainer/productionProgress";

type Frame = { path: string; url: string };
type Clip = { start: number; end: number; prompt: string; state: string; video?: string; error?: string; jobId?: string; requestId?: string };
type SavedStory = { narration: string; storyPrompt: string; inputMode: "write" | "paste"; targetMode: "words" | "seconds"; targetValue: number; imageStyle: CharacterImageStyleId;
  stickFigures?: StickFigures; audioMode: StoryAudioMode; voice?: string; voiceEmotion?: NarrationEmotion; voiceoverUrl: string; plan: VisualDirectorPlan | null; frames: Record<number, Frame>; clips: Clip[]; film: string };
const CLIP_SECONDS = 5;
const WRITING_NARRATION = "Writing your narration…";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const done = (s: string) => ["ready", "failed", "save_failed"].includes(s);

const STORY_PROMPT_SUGGESTIONS = [
  { label: "The savings habit", prompt: "Follow a young woman who receives her first pay cheque, puts a small amount into a savings jar, and builds an emergency fund over several months." },
  { label: "A morning reset", prompt: "Follow a man through a calm morning routine: opening the curtains, making coffee, watering a plant, and leaving home feeling ready for the day." },
  { label: "The lost notebook", prompt: "A student finds a forgotten notebook in a library, searches for its owner, and returns it to a grateful classmate." },
  { label: "From seed to table", prompt: "A grandmother and child plant tomatoes, care for them as they grow, harvest them, and cook a meal together." },
  { label: "Learning to ride", prompt: "A father teaches his daughter to ride a bicycle, from the first wobbly attempt to a confident ride along the park path." },
  { label: "The first customer", prompt: "A baker prepares a tiny shop before dawn, kneads dough, lights the oven, and welcomes the very first customer." },
];

/** Visual Director flow: plan → chained keyframes → one clip per start/end pair → joined film. */
export default function StoryFramesPage({ project, stickMode = false, animationType, videoTitle = "", workspaceStage, seedScript = !project, renderStageFooter }: {
  project?: ProjectSlot; stickMode?: boolean; animationType?: AnimationVideoType; videoTitle?: string; workspaceStage?: string; seedScript?: boolean;
  renderStageFooter?: (progress: { busy: boolean; narration: boolean; pictures: boolean; clips: boolean; film: boolean }) => React.ReactNode;
} = {}) {
  const { scriptSections, voice, setVoice, voiceEmotion, setVoiceEmotion } = useProject();
  // The page starts from what its project saved; inside a Director film a new story starts from the film's script.
  const storySlot = stickMode ? "stickStory" : "story";
  const [saved] = useState<Partial<SavedStory>>(() => project?.state?.[storySlot] ?? {});
  // An explainer project keeps its own narrator; a Director film keeps the film's narrator instead.
  const ownsVoice = !!project && !seedScript;
  useEffect(() => {
    if (!ownsVoice) return;
    if (saved.voice) setVoice(saved.voice);
    if (saved.voiceEmotion) setVoiceEmotion(saved.voiceEmotion);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- restored once when the project opens
  }, []);
  const [stickFigures, setStickFigures] = useState<StickFigures>(saved.stickFigures ?? defaultStickFigures);
  const [narration, setNarration] = useState(() => saved.narration ?? (seedScript ? scriptSections.map((s) => s.text).join(" ") : ""));
  const [imageStyle, setImageStyle] = useState<CharacterImageStyleId>(() => animationType
    ? animationStyle(animationType, saved.imageStyle)
    : saved.imageStyle && characterImageStyle(saved.imageStyle) ? saved.imageStyle : "cinematic");
  const [audioMode, setAudioMode] = useState<StoryAudioMode>(saved.audioMode ?? "narration");
  const [voiceoverUrl, setVoiceoverUrl] = useState(saved.voiceoverUrl ?? "");
  const [voiceoverSeconds, setVoiceoverSeconds] = useState(0);
  const [captions, setCaptions] = useState(!!project?.caption_config?.enabled);
  const [inputMode, setInputMode] = useState<"write" | "paste">(saved.inputMode ?? "paste");
  const [storyPrompt, setStoryPrompt] = useState(saved.storyPrompt ?? "");
  const [targetMode, setTargetMode] = useState<"words" | "seconds">(saved.targetMode ?? "words");
  const [targetValue, setTargetValue] = useState(saved.targetValue ?? 90);
  const [plan, setPlan] = useState<VisualDirectorPlan | null>(saved.plan ?? null);
  const [frames, setFrames] = useState<Record<number, Frame>>(saved.frames ?? {});
  const [clips, setClips] = useState<Clip[]>(saved.clips ?? []);
  const [film, setFilm] = useState(saved.film ?? "");
  const [busy, setBusy] = useState("");
  const narrationController = useRef<AbortController | null>(null);
  const [error, setError] = useState("");
  const [editingPicture, setEditingPicture] = useState<number | null>(null);
  const [imageChanges, setImageChanges] = useState("");
  const [candidate, setCandidate] = useState<Frame | null>(null);
  const [region, setRegion] = useState<PictureRegion | null>(null);
  const [viewing, setViewing] = useState<{ url: string; label: string } | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const closeEditor = () => { setEditingPicture(null); setCandidate(null); setImageChanges(""); setRegion(null); };
  const highlight = (e: React.PointerEvent<HTMLDivElement>, finish: boolean) => {
    if (!drag.current) return;
    const next = regionFromDrag(drag.current, { x: e.clientX, y: e.clientY }, e.currentTarget.getBoundingClientRect());
    if (next || finish) setRegion(next);
    if (finish) drag.current = null;
  };
  const framesRef = useRef(frames); framesRef.current = frames;
  // Saved pictures are private files: their viewing links expire, so reopen them with fresh ones.
  useEffect(() => {
    const entries = Object.entries(saved.frames ?? {});
    if (!project || !entries.length) return;
    let active = true;
    void supabase.storage.from("character-inputs").createSignedUrls(entries.map(([, frame]) => frame.path), 86400).then(({ data }) => {
      if (!active || !data) return;
      const fresh = new Map(data.filter((item) => item.signedUrl).map((item) => [item.path, item.signedUrl]));
      setFrames((current) => Object.fromEntries(Object.entries(current).map(([id, frame]) => [id, { ...frame, url: fresh.get(frame.path) ?? frame.url }])));
    });
    return () => { active = false; };
  }, [project, saved]);

  async function call(name: string, body: unknown, signal?: AbortSignal) {
    const { data, error } = await supabase.functions.invoke(name, { body, ...(signal ? { signal } : {}) });
    if (error || data?.error) {
      let msg = data?.error;
      try { msg ??= (await (error as any)?.context?.json())?.error; } catch { /* keep default */ }
      throw new Error([typeof msg === "string" ? msg : "Request failed", ...(data?.issues ?? [])].join(" · "));
    }
    return data;
  }
  async function run(label: string, task: () => Promise<void>, signal?: AbortSignal) {
    setBusy(label); setError("");
    try { await task(); } catch (e) { if (!signal?.aborted) setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  }

  const clearPlannedWork = () => { setPlan(null); setFrames({}); setClips([]); setFilm(""); };
  const selectedStyle = characterImageStyle(imageStyle)!;
  const planStyleName = plan?.stick_figures ? stickPresets[plan.stick_figures.preset].name : selectedStyle.name;
  const castNeedsPlan = !!(stickMode && plan && stickSettingsSignature(plan.stick_figures) !== stickSettingsSignature(stickFigures));
  const namedCast = stickFigures.cast.map(person => person.name.trim().toLowerCase());
  const invalidCast = stickMode && (namedCast.some(name => !name) || new Set(namedCast).size !== namedCast.length);
  const writeNarration = () => {
    const controller = new AbortController();
    narrationController.current = controller;
    return run(WRITING_NARRATION, async () => {
      const data = await call("visual-director", { action: "write_narration", prompt: storyPrompt, target: { mode: targetMode, value: targetValue } }, controller.signal);
      if (controller.signal.aborted) return;
      setNarration(data.narration);
      setInputMode("paste");
      clearPlannedWork(); setVoiceoverUrl("");
    }, controller.signal).finally(() => { if (narrationController.current === controller) narrationController.current = null; });
  };
  const makePlan = () => run("Planning the story…", async () => {
    const style = storyPictureStyle(imageStyle, animationType);
    const data = await call("visual-director", { action: "plan", narration, audio_mode: audioMode,
      ...(stickMode ? { stick_figures: stickFigures } : { style }) });
    setPlan(data.plan); setFrames({}); setClips([]); setFilm("");
  });
  const generateNarration = () => run("Generating narration audio…", async () => {
    const data = await call("generate-speech", { text: narration.trim(), voice, emotion: voiceEmotion, response_format: "mp3" });
    if (!data.audio_url) throw new Error("No narration audio was returned.");
    setVoiceoverUrl(data.audio_url);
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
  const reviseImage = () => run(`Changing picture ${editingPicture}…`, async () => {
    const data = await call("visual-director", { action: "revise_image", plan, shot: editingPicture,
      source_path: frames[editingPicture!].path, changes: imageChanges.trim(), ...(region ? { region } : {}) });
    if (!data.path || !data.url) throw new Error("No revised picture was returned. Your current picture is kept.");
    setCandidate({ path: data.path, url: data.url });
  });
  const acceptImage = () => {
    if (!candidate || editingPicture == null || !plan) return;
    const affected = affectedPictureIds(plan, editingPicture);
    const next = { ...framesRef.current };
    affected.forEach((id) => { delete next[id]; });
    next[editingPicture] = candidate;
    framesRef.current = next; setFrames(next);
    setClips((current) => current.filter((c) => !affected.includes(c.start) && !affected.includes(c.end)));
    setFilm(""); closeEditor();
  };
  const animate = () => run("Animating clips…", async () => {
    // Image acceptance already removes affected clips; keep every remaining completed pair.
    // A clip still being made when the page was left is picked up again, never paid for twice.
    const list: Clip[] = keyframeClips(plan!).map((c) => {
      const kept = clips.find((item) => item.start === c.start && item.end === c.end);
      return kept && (kept.video || (!done(kept.state) && (kept.jobId || kept.requestId))) ? kept : { ...c, state: "submitting", requestId: crypto.randomUUID(),
        ...(animationType ? { prompt: animationClipPrompt(animationType, plan!.visual_style, c.prompt) } : {}) };
    });
    setClips(list);
    const jobs = await Promise.all(list.map(async (c, i) => {
      if (c.video) return null;
      if (c.jobId) return { id: c.jobId };
      try {
        const data = await call("character-animation", { action: "submit", request_id: c.requestId ?? crypto.randomUUID(), image_path: frames[c.start].path,
          end_image_path: frames[c.end].path, prompt: c.prompt, duration: CLIP_SECONDS, audio_enabled: clipAudioEnabled(audioMode) });
        list[i] = { ...c, jobId: data.job?.id };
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
    if (needsNarration(audioMode) && !voiceoverUrl) throw new Error("Generate the narration audio before joining the film.");
    const ready = clips.filter((c) => c.video);
    const { job_id } = await call("studio-stitch", { action: "submit", video_clips: ready.map((c, i) => ({ url: c.video, shot_index: i })),
      ...(needsNarration(audioMode) ? { voiceover_url: voiceoverUrl } : {}),
      ...(animationType ? { animation_type: animationType } : {}) });
    for (;;) {
      await wait(8000);
      const r = await call("studio-stitch", { action: "status", job_id });
      if (r.status === "COMPLETED") { setFilm(sequenceVideoUrl(r.output)); return; }
      if (["FAILED", "CANCELLED", "TIMED_OUT"].includes(r.status)) throw new Error("Joining the clips failed. Your clips are kept.");
    }
  });

  const allFrames = plan && plan.shots.every((s) => frames[s.shot_index]);
  const allClipsReady = plan && keyframeClips(plan).every((pair) =>
    clips.some((c) => c.start === pair.start && c.end === pair.end && c.video));
  const readyClips = clips.filter((c) => c.video).length;
  const wordCount = countSpokenWords(narration);
  const captionSeconds = needsNarration(audioMode) ? voiceoverSeconds || estimatedNarrationSeconds(wordCount) : readyClips * CLIP_SECONDS;
  const cues = captions && plan ? spreadCues(plan.shots.map((s) => s.narration_line), captionSeconds) : [];
  const drawn = Object.keys(frames).length;
  const progress = film ? "Film ready" : readyClips ? `${readyClips} clips animated` : plan ? `${drawn} of ${plan.shots.length} pictures drawn` : narration.trim() ? "Narration written" : "Not started";
  const story: SavedStory = { narration, storyPrompt, inputMode, targetMode, targetValue, imageStyle, ...(stickMode ? { stickFigures } : {}), audioMode, ...(ownsVoice ? { voice, voiceEmotion } : {}), voiceoverUrl, plan, frames, clips, film };
  const snapshot = JSON.stringify([story, captions, progress]);
  const loadedSnapshot = useRef(snapshot);
  useEffect(() => {
    if (!project || snapshot === loadedSnapshot.current) return;
    loadedSnapshot.current = snapshot;
    project.save(storySlot, story, { caption_config: { enabled: captions }, progress });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the snapshot covers every saved value
  }, [snapshot]);
  const validTarget = targetMode === "words"
    ? targetValue >= MIN_NARRATION_WORDS && targetValue <= MAX_NARRATION_WORDS
    : targetValue >= MIN_NARRATION_SECONDS && targetValue <= MAX_NARRATION_SECONDS;
  return (
    <div className="story-workspace space-y-5" data-active-stage={workspaceStage}>
      <div hidden={!!workspaceStage} className="workspace-page-head"><div><h2>{stickMode ? "Stick Figures" : "Story Frames"}</h2><p>The director plans every picture, each next picture is an edit of the one before, and every clip moves from one picture to the next.</p></div><div className="flex flex-wrap items-center gap-2"><ViralTitleDrawer title={videoTitle} topic={storyPrompt || narration} /><Button asChild variant="outline" size="sm"><Link to="/dashboard/social-readiness">Social Readiness Lab</Link></Button></div></div>
      <section data-story-stage="script" className="workspace-card space-y-4">
        <div data-video-stage="script"><h3 className="font-bold">1 · Narration</h3><p className="text-sm text-muted-foreground">Start with a short idea, or paste narration you have already written.</p></div>
        <div className="flex w-fit rounded-lg bg-muted p-1" role="group" aria-label="Narration input method">
          <Button type="button" size="sm" variant={inputMode === "write" ? "default" : "ghost"} onClick={() => setInputMode("write")}>Write from a prompt</Button>
          <Button type="button" size="sm" variant={inputMode === "paste" ? "default" : "ghost"} onClick={() => setInputMode("paste")}>Use my narration</Button>
        </div>
        {inputMode === "write" ? <div className="space-y-4 rounded-xl border border-border p-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">Need an idea?</p>
              <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => {
                const choices = STORY_PROMPT_SUGGESTIONS.filter((s) => s.prompt !== storyPrompt);
                setStoryPrompt(choices[Math.floor(Math.random() * choices.length)].prompt);
              }}><Shuffle className="mr-2 h-4 w-4" />Surprise me</Button>
            </div>
            <div className="flex flex-wrap gap-2" aria-label="Prompt suggestions">
              {STORY_PROMPT_SUGGESTIONS.map((suggestion) => <Button key={suggestion.label} type="button" size="sm" variant="secondary" className="h-auto whitespace-normal text-left" disabled={!!busy} onClick={() => setStoryPrompt(suggestion.prompt)}>{suggestion.label}</Button>)}
            </div>
          </div>
          <Textarea aria-label="Story prompt" rows={4} value={storyPrompt} onChange={(e) => setStoryPrompt(e.target.value)} placeholder="For example: Explain why saving a little money every month builds confidence and freedom." />
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-sm"><span className="block font-medium">Length by</span>
              <select aria-label="Narration length type" className="h-10 rounded-md border border-input bg-background px-3" value={targetMode} onChange={(e) => { const mode = e.target.value as "words" | "seconds"; setTargetMode(mode); setTargetValue(mode === "words" ? 90 : 45); }}>
                <option value="words">Word count</option><option value="seconds">Video length</option>
              </select>
            </label>
            <label className="space-y-1 text-sm"><span className="block font-medium">{targetMode === "words" ? "Words" : "Seconds"}</span>
              <Input className="w-32" type="number" aria-label={targetMode === "words" ? "Word count" : "Video length in seconds"} min={targetMode === "words" ? MIN_NARRATION_WORDS : MIN_NARRATION_SECONDS} max={targetMode === "words" ? MAX_NARRATION_WORDS : MAX_NARRATION_SECONDS} value={targetValue} onChange={(e) => setTargetValue(e.target.valueAsNumber)} />
            </label>
            {validTarget && <p className="pb-2 text-sm text-muted-foreground">About {targetWordCount({ mode: targetMode, value: targetValue })} words · {formatNarrationDuration(estimatedNarrationSeconds(targetWordCount({ mode: targetMode, value: targetValue })))}</p>}
          </div>
          {busy === WRITING_NARRATION ? <Button type="button" variant="outline" onClick={() => narrationController.current?.abort()}>Stop writing</Button> : <Button onClick={writeNarration} disabled={!!busy || !storyPrompt.trim() || !validTarget}>Write narration</Button>}
        </div> : <Textarea aria-label="Narration" rows={6} value={narration} onChange={(e) => { setNarration(e.target.value); clearPlannedWork(); setVoiceoverUrl(""); }} placeholder="Paste your finished narration here, or write it in your own words." />}
      </section>
      <section data-story-stage="visuals" className="workspace-card space-y-4"><div className="ws-panel-head"><h3>Visual direction</h3><span className="ws-mono text-xs text-muted-foreground">STYLE & CONTINUITY</span></div>
        {stickMode ? <StickFigureSettings value={stickFigures} onChange={setStickFigures} disabled={!!busy} /> :
        <div className="space-y-2 rounded-xl border border-border p-4">
          <div><h4 className="text-sm font-semibold">Image types</h4><p className="text-sm text-muted-foreground">The sample guides the first picture, and the same style stays anchored through every later edit.</p>
            {animationType && <p className="text-sm text-muted-foreground">Join your clips to preview the finished {animationType === "frame-by-frame" ? "12-drawing-per-second" : "8-pose-per-second"} motion.</p>}</div>
          <CharacterImageStylePicker styles={animationType ? animationVideoTypes[animationType].styles : undefined} value={imageStyle} allowAuto={false} disabled={!!busy} onChange={(next) => { if (!next || next === imageStyle) return; setImageStyle(next); clearPlannedWork(); }} />
        </div>}
      </section>
      <section data-story-stage="script" className="workspace-card space-y-4">
        <fieldset className="space-y-3 rounded-xl border border-border p-4" disabled={!!busy}>
          <legend className="px-1 text-sm font-semibold">Audio</legend>
          <div className="grid gap-2 md:grid-cols-3">
            {([
              ["narration", "Narration", "Silent clips with an ElevenLabs voiceover."],
              ["in_video", "In-video sound", "LTX speech and effects, with no added narration."],
              ["mixed", "Narration + in-video sound", "Keep LTX sound beneath the ElevenLabs voiceover."],
            ] as const).map(([mode, label, description]) => <label key={mode} className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${audioMode === mode ? "border-primary bg-primary/5" : "border-border"}`}>
              <input type="radio" name="story-audio" className="mt-1" value={mode} checked={audioMode === mode} onChange={() => { if (mode === audioMode) return; setAudioMode(mode); clearPlannedWork(); }} />
              <span><span className="block font-medium">{label}</span><span className="mt-1 block text-xs text-muted-foreground">{description}</span></span>
            </label>)}
          </div>
          {needsNarration(audioMode) && <div className="space-y-3 rounded-lg bg-muted/40 p-3">
            <VoiceSettings value={voice} onChange={(next) => { setVoice(next); setVoiceoverUrl(""); }} emotion={voiceEmotion} onEmotionChange={(next) => { setVoiceEmotion(next); setVoiceoverUrl(""); }} disabled={!!busy} />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" onClick={generateNarration} disabled={!!busy || !narration.trim()}>{voiceoverUrl ? "Regenerate narration" : "Generate narration"}</Button>
              {voiceoverUrl && <audio aria-label="Generated narration" src={voiceoverUrl} controls className="h-10 min-w-0 flex-1" onLoadedMetadata={(e) => setVoiceoverSeconds(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} />}
            </div>
          </div>}
          <p className="text-xs text-muted-foreground">The picture plan is written for the audio you choose, so changing it clears the plan.</p>
          {audioMode !== "narration" && <p className="text-xs text-muted-foreground">LTX creates sound inside each clip. Character voices may vary between clips until voice consistency is added.</p>}
        </fieldset>
        <ClosedCaptionToggle checked={captions} onChange={setCaptions} disabled={!!busy}
          note={audioMode === "in_video" ? "Captions follow your story text, which may differ from what the characters say in the clips. Viewers can switch them on or off, and you can download them as an SRT file." : undefined} />
      </section>
      <section data-story-stage="visuals" className="workspace-card space-y-4">
        {invalidCast && <p className="text-sm text-destructive">Give each recurring character a distinct name.</p>}
        {castNeedsPlan && <p role="status" className="text-sm text-muted-foreground">Plan the pictures again to use the updated stick figure settings. Your current pictures and clips still use the earlier plan.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={makePlan} disabled={!!busy || !narration.trim() || invalidCast}>Plan the pictures</Button>
          {narration.trim() && <p className="text-sm text-muted-foreground">{wordCount} words · about {formatNarrationDuration(estimatedNarrationSeconds(wordCount))} at a natural pace</p>}
        </div>
      </section>
      {busy && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />{busy}</p>}
      {plan && <ProductionProgress percent={clipProductionProgress(drawn + readyClips + (voiceoverUrl ? 1 : 0), plan.shots.length + keyframeClips(plan).length + (needsNarration(audioMode) ? 1 : 0), !!film)}
        detail={`${drawn} of ${plan.shots.length} pictures · ${readyClips} of ${keyframeClips(plan).length} clips saved`}
        status={error ? "Paused — review the error below. Saved work is kept." : busy || (film ? "Film ready" : allClipsReady ? "Ready to join clips" : "Waiting for the next production step")} />}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {plan && <section data-story-stage="visuals" data-video-stage="visuals" className="workspace-card space-y-3">
        <div className="flex items-center justify-between gap-3"><h3 className="font-bold">2 · Picture plan · {plan.shots.length} pictures · {planStyleName}</h3>
          <Button onClick={makeFrames} disabled={!!busy || !!allFrames || castNeedsPlan}>{Object.keys(frames).length ? "Continue drawing" : "Draw the pictures"}</Button></div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{plan.shots.map((s) => <article key={s.shot_index} className="rounded-xl border border-border p-3 text-sm space-y-2">
          {frames[s.shot_index]
            ? <button type="button" className="block w-full overflow-hidden rounded-lg bg-muted" aria-label={`View picture ${s.shot_index} full size`} onClick={() => setViewing({ url: frames[s.shot_index].url, label: `Picture ${s.shot_index}` })}>
              <img src={frames[s.shot_index].url} alt={`Picture ${s.shot_index}`} className="h-auto w-full" /></button>
            : <div className="aspect-[3/2] rounded-lg bg-muted" />}
          <p className="font-semibold">Picture {s.shot_index} · {s.generation_mode === "edit_previous" ? `edit of picture ${s.source_shot_index}` : "new scene"}</p>
          {frames[s.shot_index] && <Button type="button" size="sm" variant="outline" disabled={!!busy} aria-label={`Change picture ${s.shot_index}`} onClick={() => { setEditingPicture(s.shot_index); setImageChanges(""); setCandidate(null); setRegion(null); setError(""); }}>Change picture</Button>}
          <p className="text-muted-foreground">“{s.narration_line}”</p>
          <p><span className="font-medium">Motion:</span> {s.motion_direction}</p>
          <p><span className="font-medium">Position:</span> {s.delta_action.relative_distance}</p>
          {s.object_ledger && <>
            <p><span className="font-medium">Moves:</span> {s.object_ledger.moving.length ? s.object_ledger.moving.map((m) => `${m.object}: ${m.from} → ${m.to}`).join("; ") : s.generation_mode === "new_canvas" ? "Starting positions" : "Nothing"}</p>
            {s.object_ledger.stationary.length > 0 && <details><summary className="cursor-pointer font-medium">Stays in place · {s.object_ledger.stationary.length}</summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">{s.object_ledger.stationary.map((o) => <li key={o.object}>{o.object}: {o.position}</li>)}</ul></details>}
          </>}
          {audioMode !== "narration" && s.sound_cue && <p><span className="font-medium">Sound:</span> {s.sound_cue}</p>}
        </article>)}</div>
      </section>}
      {allFrames && <section data-story-stage="generate edit" data-video-stage="generate" className="workspace-card space-y-3">
        <div className="flex items-center justify-between gap-3"><h3 className="font-bold">3 · Clips · {keyframeClips(plan!).length}</h3>
          <Button hidden={workspaceStage === "edit"} onClick={animate} disabled={!!busy || !!allClipsReady || castNeedsPlan}>{clips.some((c) => !c.video && c.jobId && !done(c.state)) ? "Continue animating" : "Animate clips"}</Button></div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{clips.map((c) => <article key={`${c.start}-${c.end}`} className="rounded-xl border border-border p-3 text-sm space-y-2">
          <p className="font-semibold">Picture {c.start} → {c.end} · {c.state}</p>
          {c.video ? <AdaptiveVideo src={c.video} controls className="w-full rounded-lg" /> : <div className="grid grid-cols-2 gap-2"><img src={frames[c.start].url} alt="Start" className="h-auto w-full rounded" /><img src={frames[c.end].url} alt="End" className="h-auto w-full rounded" /></div>}
          {c.error && <p className="text-destructive text-xs">{c.error}</p>}
        </article>)}</div>
        {readyClips >= 2 && <div hidden={workspaceStage === "generate"} data-video-stage="edit" className="flex flex-wrap items-center gap-3">
          <Button onClick={join} disabled={!!busy || (needsNarration(audioMode) && !voiceoverUrl)}>Join {readyClips} clips into a film</Button>
          {needsNarration(audioMode) && !voiceoverUrl && <p className="text-sm text-muted-foreground">Generate the narration audio above before joining.</p>}
        </div>}
      </section>}
      {film && <section data-story-stage="edit export" data-video-stage="export" className="workspace-card space-y-3"><h3 className="font-bold">4 · Film</h3>
        <AdaptiveVideo src={film} controls className="w-full rounded-lg">{cues.length > 0 && <CaptionTrack cues={cues} />}</AdaptiveVideo>
        {cues.length > 0 && <CaptionDownload cues={cues} />}</section>}
      {workspaceStage === "generate" && !allFrames && <section className="ws-panel"><div className="ws-panel-head"><h3>Generation room</h3></div><div className="ws-empty"><h3>Prepare your pictures first</h3><p>Open Visuals to plan and draw the start and end pictures for your clips. Saved pictures and completed clips are reused.</p></div></section>}
      {workspaceStage === "edit" && !allFrames && <section className="ws-panel"><div className="ws-panel-head"><h3>Film review</h3></div><div className="ws-empty"><h3>No clips to review yet</h3><p>Prepare your pictures in Visuals, then animate them in Generate. Your clips will appear here for review and joining.</p></div></section>}
      {workspaceStage === "export" && !film && <section className="ws-panel"><div className="ws-panel-head"><h3>Delivery</h3></div><div className="ws-empty"><h3>Your film is not joined yet</h3><p>Review and join your ready clips in Edit, then return here for the finished film and captions.</p></div></section>}
      <Dialog open={editingPicture != null} onOpenChange={(open) => { if (!open && !busy) closeEditor(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader><DialogTitle>Change picture {editingPicture}</DialogTitle>
            <DialogDescription>Drag across the picture to highlight what you mean, then describe what should change. The current picture stays in place until you accept the revision.</DialogDescription></DialogHeader>
          {editingPicture != null && <div className={candidate ? "grid grid-cols-2 gap-3" : "space-y-2"}>
            <div><div className="mb-1 flex items-center justify-between gap-2"><p className="text-sm font-medium">Current picture</p>
              {region && !candidate && <Button type="button" size="sm" variant="ghost" disabled={!!busy} onClick={() => setRegion(null)}>Clear highlight</Button>}</div>
              <div data-testid="highlight-surface" className={`relative select-none overflow-hidden rounded-lg ${candidate || busy ? "" : "cursor-crosshair touch-none"}`}
                onPointerDown={(e) => { if (candidate || busy) return; e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { x: e.clientX, y: e.clientY }; setRegion(null); }}
                onPointerMove={(e) => highlight(e, false)} onPointerUp={(e) => highlight(e, true)} onPointerCancel={() => { drag.current = null; }}>
                <img src={frames[editingPicture]?.url} alt={`Current picture ${editingPicture}`} draggable={false} className="pointer-events-none h-auto w-full" />
                {region && <div data-testid="highlight-box" className="pointer-events-none absolute rounded-sm border-2 border-primary bg-primary/25 shadow-[0_0_0_9999px_hsl(var(--background)/0.45)]"
                  style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.w * 100}%`, height: `${region.h * 100}%` }} />}
              </div>
              {!candidate && <p className="mt-1 text-xs text-muted-foreground">{region ? "Your changes will be applied to the highlighted area." : "No highlight: your changes apply to the whole picture."}</p>}</div>
            {candidate && <div><p className="mb-1 text-sm font-medium">Revised picture</p><img src={candidate.url} alt={`Revised picture ${editingPicture}`} className="h-auto w-full rounded-lg" /></div>}
          </div>}
          {!candidate && <label className="space-y-2 text-sm font-medium">What should change?
            <Textarea aria-label="Picture changes" rows={4} maxLength={2000} value={imageChanges} disabled={!!busy} onChange={(e) => setImageChanges(e.target.value)} placeholder="For example: Move the person closer to the table and put the pen in their right hand. Keep everything else the same." />
          </label>}
          <p className="text-sm text-muted-foreground">Generating a revision uses image credits. Accepting it clears later pictures that depend on it and their clips, so they can be redrawn from the corrected image. Other scenes stay unchanged; the joined film will need rebuilding.</p>
          {busy && <p role="status" className="text-sm">{busy}</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={!!busy} onClick={closeEditor}>Keep current picture</Button>
            {candidate ? <Button type="button" disabled={!!busy} onClick={acceptImage}>Use revised picture</Button>
              : <Button type="button" disabled={!!busy || !imageChanges.trim()} onClick={reviseImage}>Generate revision</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!viewing} onOpenChange={(open) => { if (!open) setViewing(null); }}>
        <DialogContent className="max-h-[95vh] w-[96vw] max-w-[96vw] overflow-auto p-4">
          <DialogHeader><DialogTitle>{viewing?.label}</DialogTitle><DialogDescription className="sr-only">Full-size view of the picture.</DialogDescription></DialogHeader>
          {viewing && <img src={viewing.url} alt={`${viewing.label} full size`} className="mx-auto h-auto max-h-[82vh] w-auto max-w-full rounded-lg" />}
        </DialogContent>
      </Dialog>
      {renderStageFooter?.({
        busy: !!busy, narration: !!narration.trim(), pictures: !!allFrames && !castNeedsPlan,
        clips: !!allFrames && readyClips >= 2, film: !!film,
      })}
    </div>
  );
}
