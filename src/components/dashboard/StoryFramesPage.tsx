import NarrationLengthMode, { type NarrationMode } from "../explainer/NarrationLengthMode";
import { BriefResearch, BriefResearchNotes } from "../explainer/BriefResearch";
import { researchNotes as parseResearchNotes, type ResearchNote } from "../../../supabase/functions/_shared/briefResearch";
import { MonetizationReminder } from "@/components/social/MonetizationCheck";
import { platformId, type MonetizationPlatform } from "../../../supabase/functions/_shared/monetizationPlatforms";
import { productionChapterAnchors } from "../../../supabase/functions/_shared/productionHooks";
import { assessProductionOpening, productionHookRequest } from "@/components/explainer/useProductionHooks";
import HookQualityReport from "@/components/explainer/HookQualityReport";
import HookCheck from "@/components/explainer/HookCheck";
import { checkWrittenPayoff, type HookPlan, type HookProgress, type HookReport, type HookSpec, type HookStrategy } from "../../../supabase/functions/_shared/hookIntelligence";
import { candidateFromSpec, chooseHookStyle, planHooks, reviewAuthoredHook } from "../../../supabase/functions/_shared/hookPlanning";
import { narrationMaxCharacters, sentences } from "../../../supabase/functions/_shared/explainerPlan";
import { toast } from "sonner";
import { generateNarration as generateSpeechNarration } from "@/lib/generateNarration";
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
import { keyframeClips, MAX_PLANNED_CLIPS, mergeVisualPlanBatches, PLAN_BATCH_BEATS, planBatchContext, splitPlanBeats, type VisualDirectorPlan } from "../../../supabase/functions/_shared/visualDirector";
import { spokenBeats } from "../../../supabase/functions/_shared/narratedCuts";
import { countSpokenWords } from "../../../supabase/functions/_shared/narrationPerformance";
import { estimatedNarrationSeconds, formatNarrationDuration, MAX_NARRATION_SECONDS, MAX_NARRATION_WORDS, MIN_NARRATION_SECONDS, MIN_NARRATION_WORDS, targetWordCount } from "../../../supabase/functions/_shared/narrationDraft";
import { sequenceVideoUrl } from "./studioSequenceUtils";
import CharacterImageStylePicker from "@/components/explainer/CharacterImageStylePicker";
import StickFigureSettings from "@/components/explainer/StickFigureSettings";
import { defaultStickFigures, stickPresets, stickSettingsSignature, type StickFigures } from "../../../supabase/functions/_shared/stickFigures";
import { VoiceSettings } from "@/components/explainer/VoiceSettings";
import { characterImageStyle, type CharacterImageStyleId } from "../../../supabase/functions/_shared/characterImageStyles";
import { CHARACTER_CLIP_SECONDS } from "../../../supabase/functions/_shared/characterVideo";
import { defaultParallelShots } from "../../../supabase/functions/_shared/filmLimits";
import { CaptionDownload, CaptionTrack, ClosedCaptionToggle } from "@/components/explainer/ClosedCaptions";
import { spreadCues } from "@/components/explainer/closedCaptions";
import type { ProjectSlot } from "@/components/projects/storyProjects";
import ProductionProgress from "@/components/explainer/ProductionProgress";
import { clipProductionProgress } from "@/components/explainer/productionProgress";

type Frame = { path: string; url: string };
type Clip = { start: number; end: number; prompt: string; state: string; video?: string; error?: string; jobId?: string; requestId?: string };
type SavedPlanBatches = { signature: string; batches: VisualDirectorPlan[] };
type JoinedHookJob = {id:string;stitchId:string;phase:"stitching"|"reviewing"};
type SavedStory = { narrationMode?:NarrationMode; fullScopeNarration?:string; fullScopeRemainder?:string; fullScopeBrief?:string; researchNotes?: ResearchNote[]; monetizationPlatform?: MonetizationPlatform | null; joinedHookJob?:JoinedHookJob; hookPlan?:HookPlan; hookProgress?:HookProgress; hookReport?:HookReport; hookBrief?:string; narrationWords?:{word:string;start:number;end:number}[]; narration: string; storyPrompt: string; inputMode: "write" | "paste"; targetMode: "words" | "seconds"; targetValue: number; imageStyle: CharacterImageStyleId;
  stickFigures?: StickFigures; soundtrackUrl?: string; voice?: string; voiceEmotion?: NarrationEmotion; voiceoverUrl: string; plan: VisualDirectorPlan | null; planBatches?: SavedPlanBatches | null; frames: Record<number, Frame>; clips: Clip[]; film: string };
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

/** Visual Director flow: plan → storyboard keyframes → silent clips → narrated film. */
export default function StoryFramesPage({ project, stickMode = false, videoTitle = "", workspaceStage, standaloneHooks = false, seedScript = !project, renderStageFooter }: {
  project?: ProjectSlot; stickMode?: boolean; videoTitle?: string; workspaceStage?: string; standaloneHooks?:boolean; seedScript?: boolean;
  renderStageFooter?: (progress: { busy: boolean; narration: boolean; pictures: boolean; clips: boolean; film: boolean }) => React.ReactNode;
} = {}) {
  const { scriptSections, scriptDraft, voice, setVoice, voiceEmotion, setVoiceEmotion, soundtrackTracks = [] } = useProject();
  // The page starts from what its project saved; inside a Director film a new story starts from the film's script.
  const storySlot = stickMode ? "stickStory" : "story";
  const [saved] = useState<Partial<SavedStory>>(() => project?.state?.[storySlot] ?? {});
  const [platform, setPlatform] = useState(() => platformId(saved.monetizationPlatform !== undefined ? saved.monetizationPlatform
    : project?.state?.form?.monetizationPlatform ?? (standaloneHooks ? scriptDraft?.monetizationPlatform : undefined)));
  const [researchNotes,setResearchNotes] = useState(()=>parseResearchNotes(saved.researchNotes));
  const publishingTarget = platform ? {monetizationPlatform: platform} : {};
  const hooksEnabled = !!workspaceStage || standaloneHooks;
  const inheritedHook = standaloneHooks && seedScript ? scriptDraft?.productionHook?.plan : undefined;
  const [hookPlan,setHookPlan] = useState(saved.hookPlan ?? (!saved.narration && !saved.plan ? inheritedHook : undefined));
  const [hookProgress,setHookProgress] = useState(saved.hookProgress);
  const [hookBrief,setHookBrief] = useState(saved.hookBrief);
  const [joinedHookJob,setJoinedHookJob] = useState(saved.joinedHookJob);
  const [hookReport,setHookReport] = useState<HookReport | undefined>(saved.hookReport ?? (saved.film && saved.hookPlan && !saved.joinedHookJob
    ? {status:"unavailable",openingScore:saved.hookPlan.selected.score,points:[],summary:"No finished hook check was saved for this video."}
    : undefined));
  const [narrationMode,setNarrationMode] = useState<NarrationMode>(saved.narrationMode ?? "time_bound");
  const [fullScopeNarration,setFullScopeNarration] = useState(saved.fullScopeNarration ?? "");
  const [fullScopeRemainder,setFullScopeRemainder] = useState(saved.fullScopeRemainder ?? "");
  const [fullScopeBrief,setFullScopeBrief] = useState(saved.fullScopeBrief ?? "");
  const [narrationWords,setNarrationWords] = useState(saved.narrationWords ?? []);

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
  const [imageStyle, setImageStyle] = useState<CharacterImageStyleId>(saved.imageStyle && characterImageStyle(saved.imageStyle) ? saved.imageStyle : "cinematic");
  const [soundtrackUrl, setSoundtrackUrl] = useState(saved.soundtrackUrl ?? "");
  const [voiceoverUrl, setVoiceoverUrl] = useState(saved.voiceoverUrl ?? "");
  const [voiceoverSeconds, setVoiceoverSeconds] = useState(0);
  const [captions, setCaptions] = useState(!!project?.caption_config?.enabled);
  const [inputMode, setInputMode] = useState<"write" | "paste">(saved.inputMode ?? "paste");
  const [storyPrompt, setStoryPrompt] = useState(saved.storyPrompt ?? "");
  const [targetMode, setTargetMode] = useState<"words" | "seconds">(saved.targetMode ?? "words");
  const [targetValue, setTargetValue] = useState(saved.targetValue ?? 90);
  const [plan, setPlan] = useState<VisualDirectorPlan | null>(saved.plan ?? null);
  const [planBatches, setPlanBatches] = useState<SavedPlanBatches | null>(saved.planBatches ?? null);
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
  const openPictureEditor = (picture: number) => {
    setEditingPicture(picture); setImageChanges(""); setCandidate(null); setRegion(null); setError("");
  };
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
  }, [project?.id, saved]);

  async function call(name: string, body: unknown, signal?: AbortSignal) {
    const { data, error } = await supabase.functions.invoke(name, { body, ...(signal ? { signal } : {}) });
    if (error || data?.error) {
      let raw: unknown = data?.error;
      let issues: string[] = Array.isArray(data?.issues) ? data.issues : [];
      if (raw == null && (error as any)?.context) {
        try {
          const ctx = (error as any).context as Response;
          const parsed = await (ctx.clone ? ctx.clone().json() : ctx.json());
          if (parsed?.error != null) raw = parsed.error;
          else if (typeof parsed?.message === "string") raw = parsed.message;
          if (!issues.length && Array.isArray(parsed?.issues)) issues = parsed.issues;
        } catch { /* keep fallback */ }
      }
      const formatError = (value: unknown): string => {
        if (typeof value === "string" && value.trim()) return value.trim();
        if (value && typeof value === "object") {
          const entries = Object.entries(value as Record<string, unknown>)
            .flatMap(([k, v]) => (Array.isArray(v) ? v.map((item) => `${k}: ${String(item)}`) : v ? [`${k}: ${String(v)}`] : []));
          if (entries.length) return entries.join("; ");
        }
        return typeof (error as any)?.message === "string" && (error as any).message.trim() ? (error as any).message.trim() : "Request failed";
      };
      throw new Error([formatError(raw), ...issues].join(" · "));
    }
    return data;
  }
  useEffect(() => {
    if (!joinedHookJob || hookReport) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const job = joinedHookJob;
    const ready = (url: string) => {
      setFilm(url);
      if (job.phase === "stitching") setJoinedHookJob({...job,phase:"reviewing"});
    };
    const failed = () => {
      setJoinedHookJob(undefined);
      setError("Joining the clips failed. Your clips are kept.");
    };
    const refresh = async () => {
      // The stitch service can deliver the film even if the check is unavailable.
      if (job.phase === "stitching") {
        try {
          const result = await call("studio-stitch",{action:"status",job_id:job.stitchId},AbortSignal.timeout?.(10000));
          if (!live) return;
          if (result.status === "COMPLETED") ready(sequenceVideoUrl(result.output));
          if (["FAILED","CANCELLED","TIMED_OUT"].includes(result.status)) {failed();return;}
        } catch { /* The worker may still have a saved result. */ }
      }
      try {
        const check = await call("studio-stitch",{action:"hook_status",id:job.id},AbortSignal.timeout?.(10000));
        if (!live) return;
        if (check.state === "failed") {failed();return;}
        if (check.film_url) ready(sequenceVideoUrl({url:check.film_url}));
        if (check.report) {setHookReport(check.report);return;}
      } catch { /* Retry read-only status if the service is temporarily unavailable. */ }
      if (live) timer=setTimeout(refresh,5000);
    };
    void refresh();
    return ()=>{live=false;clearTimeout(timer);};
    // The queue ID and phase identify this poll. Requests use no editable draft inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[joinedHookJob,hookReport]);

  async function run(label: string, task: () => Promise<void>, signal?: AbortSignal) {
    setBusy(label); setError("");
    try { await task(); } catch (e) { if (!signal?.aborted) setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  }

  const clearJoinedFilm = () => { setJoinedHookJob(undefined); setHookReport(undefined); setFilm(""); };
  const clearPlannedWork = () => { setPlan(null); setPlanBatches(null); setFrames({}); setClips([]); clearJoinedFilm(); };
  const selectedStyle = characterImageStyle(imageStyle)!;
  const planStyleName = plan?.stick_figures ? stickPresets[plan.stick_figures.preset].name : selectedStyle.name;
  const castNeedsPlan = !!(stickMode && plan && stickSettingsSignature(plan.stick_figures) !== stickSettingsSignature(stickFigures));
  const namedCast = stickFigures.cast.map(person => person.name.trim().toLowerCase());
  const invalidCast = stickMode && (namedCast.some(name => !name) || new Set(namedCast).size !== namedCast.length);
  const planSignature = JSON.stringify([narration.trim(), stickMode ? stickSettingsSignature(stickFigures) : imageStyle, ...(platform ? [platform] : [])]);
  const plannedBeats = narration.trim()
    ? spokenBeats(narration.trim(), Math.max(1, Math.ceil(countSpokenWords(narration.trim()) / (CHARACTER_CLIP_SECONDS * 2.5))))
    : [];
  const plannedChunks = plannedBeats.length > PLAN_BATCH_BEATS ? splitPlanBeats(plannedBeats, PLAN_BATCH_BEATS) : [];
  const savedBatchProgress = planBatches?.signature === planSignature && plannedChunks.length > 0 && planBatches.batches.length > 0 && planBatches.batches.length < plannedChunks.length
    ? planBatches.batches
    : null;
  const hookFormat = standaloneHooks ? "director" : stickMode ? "stick-figure" : "character";
  const requestHook = (body:Record<string,unknown>,_label:string,signal?:AbortSignal) => call("generate-script",{
    ...(researchNotes.length ? {researchNotes} : {}),
    explainerBrief:(storyPrompt.trim() || narration.trim()).slice(0,5000),format:hookFormat,
    seconds:Math.min(1800,Math.max(1,Math.round(estimatedNarrationSeconds(targetWordCount({mode:targetMode,value:targetValue}))))),...publishingTarget,...body,
  },signal);
  const editedOpening = !!hookPlan?.selected.openingNarration && !narration.trimStart().startsWith(hookPlan.selected.openingNarration);
  async function reviewEditedHook() {
    if (!hookPlan) {
      const next = await assessProductionOpening(narration,plan?.shots[0]?.image_prompt,undefined,
        productionHookRequest(storyPrompt || narration,hookFormat,estimatedNarrationSeconds(countSpokenWords(narration)),undefined,platform));
      setHookPlan(next);
      return next;
    }
    if (!editedOpening) return hookPlan;
    const candidate = {...candidateFromSpec(hookPlan.selected),openingNarration:sentences(narration)[0]?.trim() ?? ""};
    const selected = await reviewAuthoredHook(candidate,requestHook,narration);
    const next = {...hookPlan,selected};
    setHookPlan(next);
    return next;
  }
  function applyStoryHook(selected:HookSpec) {
    if (!hookPlan) return;
    const old = hookPlan.selected.openingNarration;
    const text = narration.trimStart();
    const tail = !old ? text : text.startsWith(old) ? text.slice(old.length) : text.slice((sentences(text)[0] ?? "").length);
    const next = [selected.openingNarration,tail.trim()].filter(Boolean).join(" ");
    const assets = !!voiceoverUrl || !!Object.keys(frames).length;
    setNarration(next);
    setHookPlan(checkWrittenPayoff({...hookPlan,selected,sceneNeedsRegeneration:assets},next.slice(-4000)));
    setVoiceoverUrl("");
    setNarrationWords([]);
    setPlanBatches(null);
    const first = plan?.shots[0];
    if (first) {
      setPlan({...plan,shots:plan.shots.map((shot,i)=>i ? shot : {...shot,image_prompt:selected.firstFrame,
        motion_direction:selected.timedVisualBeats.map(beat=>beat.visual).join(" "),needs_motion:true,
        narration_line:[selected.openingNarration,shot.narration_line.slice((sentences(shot.narration_line)[0] ?? "").length).trimStart()].filter(Boolean).join(" ")})});
      setFrames(current=>Object.fromEntries(Object.entries(current).filter(([index])=>+index!==first.shot_index)));
      setClips(current=>current.filter(clip=>clip.start!==first.shot_index));
    }
  }
  function changeStoryHook(strategy:HookStrategy,rewrite = false) {
    const earlier = !rewrite && hookPlan?.candidates.find(candidate=>candidate.strategy===strategy);
    if (earlier) { applyStoryHook({...earlier,strategySource:"user"});return; }
    void run("Writing selected hook…",async()=>applyStoryHook(await chooseHookStyle(strategy,requestHook,hookPlan?.selected,rewrite)));
  }
  const writeNarration = (reuseFullScope = false) => {
    const controller = new AbortController();
    narrationController.current = controller;
    return run(WRITING_NARRATION, async () => {
      if (workspaceStage && narrationMode==="full_scope") {
        const brief = JSON.stringify([storyPrompt,hookFormat,platform,researchNotes]);
        let source = (reuseFullScope || (!fullScopeRemainder && fullScopeBrief === brief && !narration)) ? fullScopeNarration : "";
        if (!source.trim()) {
          const draft = await call("generate-script", {action:"story_full_scope",format:hookFormat,explainerBrief:storyPrompt,
            ...publishingTarget,...(researchNotes.length ? {researchNotes} : {})},controller.signal);
          if (controller.signal.aborted) return;
          source = draft.narration;
          setFullScopeNarration(source);
          setFullScopeBrief(brief);
        }
        const cut = await call("generate-script", {action:"story_excerpt",format:hookFormat,seconds:targetValue,fullScopeNarration:source},controller.signal);
        if (controller.signal.aborted) return;
        setNarration(cut.narration);
        setFullScopeRemainder(cut.remainder ?? "");
        setHookPlan(undefined);setHookBrief(undefined);setHookProgress(undefined);
        setInputMode("paste");
        clearPlannedWork();setVoiceoverUrl("");setNarrationWords([]);
        return;
      }
      const briefKey = JSON.stringify([storyPrompt,hookFormat,targetMode,targetValue,...(platform ? [platform] : [])]);
      let nextHook: HookPlan | undefined;
      try {
        nextHook = hooksEnabled ? hookBrief===briefKey && hookPlan ? hookPlan
        : await planHooks((body,label)=>requestHook(body,label,controller.signal),hookBrief===briefKey ? hookProgress : undefined,
          async (progress,reviewed)=>{setHookBrief(briefKey);setHookProgress(reviewed ? undefined : progress);setHookPlan(reviewed);},
          hookPlan ? [hookPlan.selected.strategy] : []) : undefined;
      } catch { if (controller.signal.aborted) return; toast.warning("The opening could not be reviewed. Writing will continue."); }
      const data = await call("visual-director", { action: "write_narration", ...publishingTarget, ...(researchNotes.length ? {researchNotes} : {}), prompt: storyPrompt, target: { mode: targetMode, value: targetValue },
        ...(nextHook ? {hook:candidateFromSpec(nextHook.selected)} : {}) }, controller.signal);
      if (controller.signal.aborted) return;
      setNarration(data.narration);
      if (nextHook) {
        setHookPlan(checkWrittenPayoff(nextHook,data.narration.slice(-4000)));
        if (nextHook.selected.status==="weak") toast.warning("This opening failed the hook check after 5 tries and is likely weak.");
      }
      setInputMode("paste");
      clearPlannedWork(); setVoiceoverUrl(""); setNarrationWords([]);
    }, controller.signal).finally(() => { if (narrationController.current === controller) narrationController.current = null; });
  };
  const makePlan = () => run("Planning the story…", async () => {
    if (plannedBeats.length > MAX_PLANNED_CLIPS) {
      throw new Error(`Use up to ${MAX_PLANNED_CLIPS.toLocaleString()} clips per film (about ${(MAX_PLANNED_CLIPS * CHARACTER_CLIP_SECONDS * 2.5).toLocaleString()} words). Split longer scripts into separate parts.`);
    }
    const style = `${selectedStyle.name}. ${selectedStyle.direction}`;
    let activeHook: HookPlan | undefined;
    if (hooksEnabled && (standaloneHooks || hookPlan)) {
      try { activeHook = await reviewEditedHook(); }
      catch { toast.warning("The opening could not be reviewed. Picture planning will continue."); }
    }
    const hook = activeHook && !activeHook.selected.firstFrame.startsWith("The author has not specified")
      ? {...candidateFromSpec(activeHook.selected),openingNarration:activeHook.selected.openingNarration.slice(0,220)} : undefined;
    const styleFields = stickMode ? { stick_figures: stickFigures } : { style };
    if (plannedChunks.length < 2) {
      const data = await call("visual-director", { action: "plan", ...publishingTarget, narration, paired_10s: true, audio_mode: "narration", ...(hook ? {hook} : {}), ...styleFields });
      setPlan(data.plan); setPlanBatches(null); setFrames({}); setClips([]); clearJoinedFilm();
      return;
    }
    const completed: VisualDirectorPlan[] = savedBatchProgress ? [...savedBatchProgress] : [];
    for (let i = completed.length; i < plannedChunks.length; i++) {
      setBusy(`Planning pictures batch ${i + 1} of ${plannedChunks.length}…`);
      const previous_context = i > 0 ? planBatchContext(completed[i - 1], i - 1, plannedChunks.length) : undefined;
      const data = await call("visual-director", {
        action: "plan_batch", ...publishingTarget,
        beats: plannedChunks[i],
        batch_index: i,
        batch_count: plannedChunks.length,
        ...(previous_context ? { previous_context } : {}),
        paired_10s: true,
        audio_mode: "narration",
        ...(i===0 && hook ? {hook} : {}),
        ...styleFields,
      });
      if (!data?.plan) throw new Error(`Batch ${i + 1} of ${plannedChunks.length} did not return a picture plan. Completed batches are saved.`);
      completed.push(data.plan);
      setPlanBatches({ signature: planSignature, batches: [...completed] });
    }
    setPlan(mergeVisualPlanBatches(completed));
    setPlanBatches(null); setFrames({}); setClips([]); clearJoinedFilm();
  });
  const generateNarration = () => run("Generating narration audio…", async () => {
    const data = await generateSpeechNarration({ text: narration.trim(), voice, emotion: voiceEmotion, response_format: "mp3", ...(hookPlan ? {word_timing:true} : {}) }, (part,total) => setBusy(`Generating narration part ${part} of ${total}…`));
    if (!data.audio_url) throw new Error("No narration audio was returned.");
    setVoiceoverUrl(data.audio_url);
    setNarrationWords(Array.isArray(data.wordTimings) ? data.wordTimings : []);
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
    clearJoinedFilm(); closeEditor();
  };
  const animate = () => run("Animating clips…", async () => {
    // Image acceptance already removes affected clips; keep every remaining completed pair.
    // A clip still being made when the page was left is picked up again, never paid for twice.
    const list: Clip[] = keyframeClips(plan!,true).map((c) => {
      const kept = clips.find((item) => item.start === c.start && item.end === c.end);
      return kept && (kept.video || kept.state === "save_failed" && kept.jobId || (!done(kept.state) && (kept.jobId || kept.requestId))) ? kept : { ...c, state: "submitting", requestId: crypto.randomUUID() };
    });
    setClips(list);
    const { parallel_clips } = await call("character-animation", { action: "limits" });
    const parallel = Number.isSafeInteger(parallel_clips) && parallel_clips > 0 ? parallel_clips : defaultParallelShots;
    async function submit(c: Clip, i: number) {
      if (c.video) return null;
      if (c.jobId) {
        if (c.state === "save_failed") list[i] = { ...c, state:"saving" };
        return { id: c.jobId };
      }
      try {
        const data = await call("character-animation", { action: "submit", request_id: c.requestId ?? crypto.randomUUID(), image_path: frames[c.start].path,
          end_image_path: frames[c.end].path, prompt: c.prompt, duration: CHARACTER_CLIP_SECONDS });
        if (!data.job?.id) throw new Error("Check this submission again before starting another take.");
        list[i] = { ...c, jobId: data.job.id, state: data.job.state ?? c.state, video: data.job.video_url ?? undefined, error: data.job.error ?? undefined };
        return data.job;
      } catch (e) { list[i] = { ...c, state: "checking", error: e instanceof Error ? e.message : String(e) }; return null; }
    }
    const jobs = [];
    for (let i=0; i<list.length; i+=parallel) {
      jobs.push(...await Promise.all(list.slice(i, i+parallel).map((clip,index)=>submit(clip,i+index))));
      setClips([...list]);
    }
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
    if (!voiceoverUrl) throw new Error("Generate the narration audio before joining the film.");
    const ready = clips.filter((c) => c.video);
    const opening = hooksEnabled ? hookPlan?.selected : undefined;
    const { job_id, hook_check_id } = await call("studio-stitch", { action: "submit",
      video_clips: ready.map((c, i) => ({ url: c.video, shot_index: i,
        words: Math.max(1,countSpokenWords(plan!.shots.find(shot=>shot.shot_index===(plan!.paired_10s ? c.start : c.end))?.narration_line ?? "")) })),
      voiceover_url: voiceoverUrl, preserve_clip_audio:false, narrated_cuts:true,
      ...(soundtrackUrl.trim() ? {soundtrack_url:soundtrackUrl.trim()} : {}),
      ...(opening ? {hook_check:{selected:opening,retention:hookPlan?.retention,
        chapter_anchors:standaloneHooks && hookPlan?.retention ? productionChapterAnchors(scriptSections) : undefined,words:narrationWords.slice(0,50000).map(({word,start,end})=>({word:word.slice(0,100),start,end}))}} : {}),
    });
    if (typeof hook_check_id === "string") {
      const next: JoinedHookJob = {id:hook_check_id,stitchId:job_id,phase:"stitching"};
      setHookReport(undefined);
      setJoinedHookJob(next);
      if (project?.checkpoint) {
        await project.checkpoint(storySlot,{...story,joinedHookJob:next,hookReport:undefined},
          {caption_config:{enabled:captions},progress:"Joining clips"});
      }
      return;
    }
    setJoinedHookJob(undefined);
    for (;;) {
      await wait(8000);
      const r = await call("studio-stitch", { action: "status", job_id });
      if (r.status === "COMPLETED") {
        setFilm(sequenceVideoUrl(r.output));
        setHookReport(opening ? {status:"unavailable",openingScore:opening.score,points:[],summary:"The hook check could not be queued. Your video is ready."} : undefined);
        return;
      }
      if (["FAILED", "CANCELLED", "TIMED_OUT"].includes(r.status)) throw new Error("Joining the clips failed. Your clips are kept.");
    }
  });

  const allFrames = plan && plan.shots.every((s) => frames[s.shot_index]);
  const plannedClips = plan ? keyframeClips(plan) : [];
  const clipsByPair = new Map(clips.map(clip => [`${clip.start}-${clip.end}`, clip]));
  const allClipsReady = plannedClips.length > 0 && plannedClips.every(({ start, end }) => clipsByPair.get(`${start}-${end}`)?.video);
  const readyClips = clips.filter((c) => c.video).length;
  const wordCount = countSpokenWords(narration);
  const captionSeconds = voiceoverSeconds || estimatedNarrationSeconds(wordCount);
  const cues = captions && plan ? spreadCues(
    plan.paired_10s ? keyframeClips(plan).map(({start})=>plan.shots[start - 1].narration_line) :
      plan.shots.map(shot=>shot.narration_line), captionSeconds,
  ) : [];
  const drawn = Object.keys(frames).length;
  const hasClipPreviews = plannedClips.length > 0 && drawn > 0;
  const progress = film ? "Film ready" : readyClips ? `${readyClips} clips animated` : plan ? `${drawn} of ${plan.shots.length} pictures drawn` : narration.trim() ? "Narration written" : "Not started";
  const story: SavedStory = { ...(narrationMode==="full_scope" ? {narrationMode} : {}),
    ...(fullScopeNarration ? {fullScopeNarration,fullScopeRemainder,fullScopeBrief} : {}), ...(researchNotes.length ? {researchNotes} : {}), monetizationPlatform:platform ?? (saved.monetizationPlatform !== undefined || project?.state?.form?.monetizationPlatform || scriptDraft?.monetizationPlatform ? null : undefined), joinedHookJob,hookPlan,hookProgress,hookBrief,hookReport,narrationWords, narration, storyPrompt, inputMode, targetMode, targetValue, imageStyle, ...(stickMode ? { stickFigures } : {}), soundtrackUrl, ...(ownsVoice ? { voice, voiceEmotion } : {}), voiceoverUrl, plan, ...(planBatches ? { planBatches } : {}), frames, clips, film };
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
      <div hidden={!!workspaceStage} className="workspace-page-head"><div><h2>{stickMode ? "Stick Figures" : "Story Frames"}</h2><p>Plan the opening and ending images for each clip, review the motion, then join the clips with narration and optional music.</p></div><div className="flex flex-wrap items-center gap-2"><ViralTitleDrawer title={videoTitle} topic={storyPrompt || narration} platform={platform} /><Button asChild variant="outline" size="sm"><Link to="/dashboard/social-readiness">Social Readiness Lab</Link></Button></div></div>
      <section data-story-stage="script" className="workspace-card space-y-4">
        <div data-video-stage="script"><h3 className="font-bold">1 · Narration</h3><p className="text-sm text-muted-foreground">Start with a short idea, or paste narration you have already written.</p></div>
        <MonetizationReminder value={platform} disabled={!!busy} onChange={setPlatform} />
        {hooksEnabled && hookPlan && <HookQualityReport plan={hookPlan} busy={!!busy} needsReview={editedOpening}
          onStyle={strategy=>changeStoryHook(strategy)} onRewrite={()=>changeStoryHook(hookPlan.selected.strategy,true)}
          onEdit={()=>{setInputMode("paste");window.setTimeout(()=>document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Narration"]')?.focus(),0);}}
          onReview={()=>void run("Reviewing opening…",async()=>{await reviewEditedHook();})} hasAssets={!!voiceoverUrl || !!Object.keys(frames).length}/>}
        {standaloneHooks && !hookPlan && narration.trim() && <Button variant="outline" size="sm" disabled={!!busy} onClick={()=>void run("Reviewing opening…",async()=>{await reviewEditedHook();})}>Review my opening</Button>}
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
              <BriefResearch title={videoTitle ?? ""} disabled={!!busy} notes={researchNotes} onChange={setResearchNotes} />
            </div>
            <div className="flex flex-wrap gap-2" aria-label="Prompt suggestions">
              {STORY_PROMPT_SUGGESTIONS.map((suggestion) => <Button key={suggestion.label} type="button" size="sm" variant="secondary" className="h-auto whitespace-normal text-left" disabled={!!busy} onClick={() => setStoryPrompt(suggestion.prompt)}>{suggestion.label}</Button>)}
            </div>
          </div>
          <BriefResearchNotes notes={researchNotes} disabled={!!busy} onChange={setResearchNotes} />
          <Textarea aria-label="Story prompt" rows={4} value={storyPrompt} onChange={(e) => setStoryPrompt(e.target.value)} placeholder="For example: Explain why saving a little money every month builds confidence and freedom." />
          <div className="flex flex-wrap items-end gap-3">
            {workspaceStage && <NarrationLengthMode value={narrationMode} disabled={!!busy} onChange={mode=>{
              setNarrationMode(mode);
              if (mode==="full_scope" && targetMode==="words") {
                setTargetMode("seconds");
                setTargetValue(Math.min(MAX_NARRATION_SECONDS,Math.max(MIN_NARRATION_SECONDS,Math.round(estimatedNarrationSeconds(targetValue)))));
              }
            }} />}
            {(!workspaceStage || narrationMode==="time_bound") && <label className="space-y-1 text-sm"><span className="block font-medium">Length by</span>
              <select aria-label="Narration length type" className="h-10 rounded-md border border-input bg-background px-3" value={targetMode} onChange={(e) => { const mode = e.target.value as "words" | "seconds"; setTargetMode(mode); setTargetValue(mode === "words" ? 90 : 45); }}>
                <option value="words">Word count</option><option value="seconds">Video length</option>
              </select>
            </label>}
            <label className="space-y-1 text-sm"><span className="block font-medium">{targetMode === "words" ? "Words" : "Seconds"}</span>
              <Input className="w-32" type="number" aria-label={targetMode === "words" ? "Word count" : "Video length in seconds"} min={targetMode === "words" ? MIN_NARRATION_WORDS : MIN_NARRATION_SECONDS} max={targetMode === "words" ? MAX_NARRATION_WORDS : MAX_NARRATION_SECONDS} value={targetValue} onChange={(e) => setTargetValue(e.target.valueAsNumber)} />
            </label>
            {validTarget && (!workspaceStage || narrationMode==="time_bound") && <p className="pb-2 text-sm text-muted-foreground">About {targetWordCount({ mode: targetMode, value: targetValue })} words · {formatNarrationDuration(estimatedNarrationSeconds(targetWordCount({ mode: targetMode, value: targetValue })))}</p>}
          </div>
          {busy === WRITING_NARRATION ? <Button type="button" variant="outline" onClick={() => narrationController.current?.abort()}>Stop writing</Button> : <Button onClick={()=>void writeNarration()} disabled={!!busy || !storyPrompt.trim() || !validTarget}>Write narration</Button>}
        </div> : <Textarea aria-label="Narration" rows={6} value={narration} onChange={(e) => { setNarration(e.target.value); clearPlannedWork(); setVoiceoverUrl(""); }} placeholder="Paste your finished narration here, or write it in your own words." />}
        {workspaceStage && !!fullScopeNarration && <details className="space-y-2 rounded-md border border-border p-3">
          <summary className="cursor-pointer font-medium">Full-depth manuscript</summary>
          <p className="text-sm text-muted-foreground">Edit the manuscript here, or edit the spoken cut in the Narration field.</p>
          <Textarea aria-label="Full-depth manuscript" rows={12} maxLength={narrationMaxCharacters} value={fullScopeNarration}
            disabled={!!busy} onChange={event=>setFullScopeNarration(event.target.value)} />
          {narrationMode==="full_scope" && <Button type="button" variant="outline" disabled={!!busy || !validTarget || !fullScopeNarration.trim()} onClick={()=>void writeNarration(true)}>Make a new video cut</Button>}
          {!!fullScopeRemainder && <details className="space-y-2"><summary className="cursor-pointer font-medium">Saved remainder · Part 2</summary>
            <Textarea aria-label="Saved remainder" rows={8} value={fullScopeRemainder} readOnly />
          </details>}
        </details>}
      </section>
      <section data-story-stage="visuals" className="workspace-card space-y-4"><div className="ws-panel-head"><h3>Visual direction</h3><span className="ws-mono text-xs text-muted-foreground">STYLE & CONTINUITY</span></div>
        {stickMode ? <StickFigureSettings value={stickFigures} onChange={setStickFigures} disabled={!!busy} /> :
        <div className="space-y-2 rounded-xl border border-border p-4">
          <div><h4 className="text-sm font-semibold">Visual style · 24 presets</h4><p className="text-sm text-muted-foreground">The sample guides the first picture, and the same style stays anchored through every later edit.</p></div>
          <CharacterImageStylePicker value={imageStyle} allowAuto={false} disabled={!!busy} onChange={(next) => { if (!next || next === imageStyle) return; setImageStyle(next); clearPlannedWork(); }} />
        </div>}
      </section>
      <section data-story-stage="script" className="workspace-card space-y-4">
        <fieldset className="space-y-3 rounded-xl border border-border p-4" disabled={!!busy}>
          <legend className="px-1 text-sm font-semibold">Audio</legend>
          <p className="text-sm text-muted-foreground">Clips are silent. Record narration and add background music when you join them.</p>
          <div className="space-y-3 rounded-lg bg-muted/40 p-3">
            <VoiceSettings value={voice} onChange={(next) => { setVoice(next); setVoiceoverUrl(""); }} emotion={voiceEmotion} onEmotionChange={(next) => { setVoiceEmotion(next); setVoiceoverUrl(""); }} disabled={!!busy} />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" onClick={generateNarration} disabled={!!busy || !narration.trim()}>{voiceoverUrl ? "Regenerate narration" : "Generate narration"}</Button>
              {voiceoverUrl && <audio aria-label="Generated narration" src={voiceoverUrl} controls className="h-10 min-w-0 flex-1" onLoadedMetadata={(e) => setVoiceoverSeconds(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} />}
            </div>
          </div>
          <label className="block text-sm">Background music URL (optional)
            <Input type="url" placeholder="https://…" value={soundtrackUrl} onChange={event=>setSoundtrackUrl(event.target.value)} />
          </label>
          {soundtrackTracks.filter(track=>track.status==="done" && track.url).map(track=>
            <Button key={track.id} type="button" variant="outline" size="sm" aria-pressed={soundtrackUrl === track.url}
              onClick={()=>setSoundtrackUrl(track.url!)}>{track.segment}</Button>)}
        </fieldset>
        <ClosedCaptionToggle checked={captions} onChange={setCaptions} />
      </section>
      <section data-story-stage="visuals" className="workspace-card space-y-4">
        {invalidCast && <p className="text-sm text-destructive">Give each recurring character a distinct name.</p>}
        {castNeedsPlan && <p role="status" className="text-sm text-muted-foreground">Plan the pictures again to use the updated stick figure settings. Your current pictures and clips still use the earlier plan.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={makePlan} disabled={!!busy || !narration.trim() || invalidCast}>{savedBatchProgress ? `Continue planning (${savedBatchProgress.length} of ${plannedChunks.length} batches)` : "Plan the pictures"}</Button>
          {narration.trim() && <p className="text-sm text-muted-foreground">{wordCount} words · about {formatNarrationDuration(estimatedNarrationSeconds(wordCount))} at a natural pace</p>}
        </div>
      </section>
      {busy && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />{busy}</p>}
      {plan && <ProductionProgress percent={clipProductionProgress(drawn + readyClips + (voiceoverUrl ? 1 : 0), plan.shots.length + plannedClips.length + 1, !!film)}
        detail={`${drawn} of ${plan.shots.length} pictures · ${readyClips} of ${plannedClips.length} clips saved`}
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
          {frames[s.shot_index] && <Button type="button" size="sm" variant="outline" disabled={!!busy} aria-label={`Change picture ${s.shot_index}`} onClick={() => openPictureEditor(s.shot_index)}>Change picture</Button>}
          <p className="text-muted-foreground">“{s.narration_line}”</p>
          <p><span className="font-medium">Motion:</span> {s.motion_direction}</p>
          <p><span className="font-medium">Position:</span> {s.delta_action.relative_distance}</p>
          {s.object_ledger && <>
            <p><span className="font-medium">Moves:</span> {s.object_ledger.moving.length ? s.object_ledger.moving.map((m) => `${m.object}: ${m.from} → ${m.to}`).join("; ") : s.generation_mode === "new_canvas" ? "Starting positions" : "Nothing"}</p>
            {s.object_ledger.stationary.length > 0 && <details><summary className="cursor-pointer font-medium">Stays in place · {s.object_ledger.stationary.length}</summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">{s.object_ledger.stationary.map((o) => <li key={o.object}>{o.object}: {o.position}</li>)}</ul></details>}
          </>}
        </article>)}</div>
      </section>}
      {hasClipPreviews && <section data-story-stage="generate edit" data-video-stage="generate" className="workspace-card space-y-3">
        <div className="flex items-center justify-between gap-3"><h3 className="font-bold">3 · Clips · {plannedClips.length}</h3>
          <Button hidden={workspaceStage === "edit"} onClick={animate} disabled={!allFrames || !!busy || allClipsReady || castNeedsPlan}>{clips.some((c) => !c.video && (c.requestId || c.jobId) && !done(c.state)) ? "Continue animating" : "Animate clips"}</Button></div>
        {!allFrames && <p className="text-sm text-muted-foreground">Draw the missing pictures in Visuals before animating.</p>}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{plannedClips.map(({ start, end }, index) => {
          const key = `${start}-${end}`;
          const clip = clipsByPair.get(key);
          const previous = plannedClips[index - 1];
          const continues = previous?.end === start;
          const clipLabel = `Clip ${index + 1}`;
          return <article key={key} aria-label={clipLabel} className="space-y-3 rounded-xl border border-border p-3 text-sm">
            <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h4 className="font-semibold">{clipLabel}{clip && <span className="ml-2 text-xs font-normal text-muted-foreground">{clip.state}</span>}</h4>
              {previous && (continues
                ? <span className="text-xs text-muted-foreground">Shares picture {start} with clip {index}</span>
                : <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">Scene change</span>)}
            </header>
            <div className="grid grid-cols-2 gap-2">
              {(["Opening", "Ending"] as const).map((side) => {
                const picture = side === "Opening" ? start : end;
                const separate = side === "Opening" || start !== end;
                const frame = separate ? frames[picture] : undefined;
                const label = `${side} picture ${picture}`;
                return <figure key={side} className="min-w-0 space-y-1">
                  <figcaption className="text-xs font-medium">{separate ? label : "Ending picture"}</figcaption>
                  {frame ? <>
                    <button type="button" className="block aspect-video w-full overflow-hidden rounded-md bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`View ${side.toLowerCase()} picture ${picture} for ${clipLabel.toLowerCase()}`}
                      onClick={() => setViewing({ url: frame.url, label: `${clipLabel} · ${label}` })}>
                      <img src={frame.url} alt={label} loading="lazy" className="h-full w-full object-contain" />
                    </button>
                    <Button type="button" size="sm" variant="outline" disabled={!!busy} aria-label={`Change ${side.toLowerCase()} picture ${picture} for ${clipLabel.toLowerCase()}`}
                      onClick={() => openPictureEditor(picture)}>Change</Button>
                  </> : <div className="grid aspect-video place-items-center rounded-md bg-muted p-2 text-center text-xs text-muted-foreground">
                    {separate ? "Picture pending" : "No separate ending picture"}
                  </div>}
                </figure>;
              })}
            </div>
            {clip?.video && <AdaptiveVideo src={clip.video} controls className="w-full rounded-lg" />}
            {clip?.error && <p className="text-destructive text-xs">{clip.error}</p>}
          </article>;
        })}</div>
        {readyClips > 0 && allClipsReady && <div hidden={workspaceStage === "generate"} data-video-stage="edit" className="flex flex-wrap items-center gap-3">
          <Button onClick={join} disabled={!!busy || !voiceoverUrl || joinedHookJob?.phase==="stitching"}>Join {readyClips} {readyClips === 1 ? "clip" : "clips"} into a film</Button>
          {joinedHookJob?.phase==="stitching" && <p role="status" className="text-sm text-muted-foreground">Joining clips in the background…</p>}
          {!voiceoverUrl && <p className="text-sm text-muted-foreground">Generate the narration audio above before joining.</p>}
        </div>}
      </section>}
      {film && <section data-story-stage="edit export" data-video-stage="export" className="workspace-card space-y-3"><h3 className="font-bold">4 · Film</h3>
        <AdaptiveVideo src={film} controls className="w-full rounded-lg">{cues.length > 0 && <CaptionTrack cues={cues} />}</AdaptiveVideo>
        {cues.length > 0 && <CaptionDownload cues={cues} />}
        {hooksEnabled && <HookCheck report={hookReport} planned={!!hookPlan} onScene={index=>{const shot=clips.filter(clip=>clip.video)[index]?.start;if(shot!==undefined && frames[shot])setEditingPicture(shot);}}/>}
        </section>}
      {workspaceStage === "generate" && !hasClipPreviews && <section className="ws-panel"><div className="ws-panel-head"><h3>Generation room</h3></div><div className="ws-empty"><h3>Prepare your pictures first</h3><p>Open Visuals to plan and draw the opening and ending pictures for your clips. Saved pictures and completed clips are reused.</p></div></section>}
      {workspaceStage === "edit" && !hasClipPreviews && <section className="ws-panel"><div className="ws-panel-head"><h3>Film review</h3></div><div className="ws-empty"><h3>No clips to review yet</h3><p>Prepare your pictures in Visuals, then animate them in Generate. Your clips will appear here for review and joining.</p></div></section>}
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
        clips: !!allClipsReady, film: !!film,
      })}
    </div>
  );
}
