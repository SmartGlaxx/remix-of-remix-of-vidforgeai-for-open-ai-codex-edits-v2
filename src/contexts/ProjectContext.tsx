import type { HookReport } from "../../supabase/functions/_shared/hookIntelligence";
import { defaultWatermark, type WatermarkConfig } from "@/types/watermark";
import { defaultVoice, narrationVoice } from "../../supabase/functions/_shared/narrationVoice";
import { normalizeNarrationEmotion, type NarrationEmotion } from "../../supabase/functions/_shared/narrationEmotion";
import { useContext, useEffect, useMemo, useRef, useState, ReactNode, MutableRefObject, Dispatch, SetStateAction } from "react";
import { ProjectContext as Ctx } from "./projectState";

import { DEFAULT_STUDIO_DRAFT, DEFAULT_SCRIPT_DRAFT, DEFAULT_MUSIC_DRAFT } from "./projectDrafts";

export type ScriptSection = { section: string; text: string };

export type VisualScene = {
  id: string;
  section: string;
  text: string;
  prompt: string;
  imageUrl?: string;
  status: "pending" | "generating" | "done" | "error";
  error?: string;
  // Storyboard fields
  conceptualPrompt?: string;
  cameraAngle?: string;
  // New: full director-ready image prompt + metadata
  imagePrompt?: string;
  openingMotion?: string;
  negativePrompt?: string;
  summary?: string;
  emotionalTone?: string;
  visualPurpose?: string;
  segmentId?: string;
  previousImageDependency?: boolean;
  // Per-frame overrides (fall back to global when undefined)
  styleOverride?: string;
  ambianceOverride?: string;
  engineOverride?: string;
  paletteOverride?: string;
  aspectOverride?: string;
};

export type VisualBible = {
  style: string;
  time_period: string;
  location_world: string;
  color_palette: string;
  lighting: string;
  camera_style: string;
  realism_level: string;
  culture_influence: string;
  recurring_motifs: string[];
  avoid: string[];
};

export type TitleCandidate = {
  title: string;
  score: number;
  views: string;
  ctr: string;
  language: string;
  reason?: string;
};

export type SeoInsights = {
  competition: "Low" | "Medium" | "High";
  search_volume: string;
  trending: string;
  primary_keyword?: string;
  notes?: string;
};

export type SoundtrackTrack = {
  id: string;
  segment: string;
  status: "generating" | "done" | "error";
  url?: string;
  source_url?: string;
  storage_path?: string;
  rehosted?: boolean;
  error?: string;
  created_at?: number;
  prompt?: string;
  duration?: number;
  format?: string;
  wordTimings?: {word:string;start:number;end:number}[];
};

export type StudioFailover = { primaryJobId?: string; primaryError: string; backupJobId: string; at: number };
export type QCStatus = "passed" | "needs_review" | "failed";
export type StudioTake = {
  pendingDecision?: boolean;
  videoUrl: string | null; lastFrame: string | null; tier: "primary" | "backup"; saved: boolean;
  jobId?: string; failover?: StudioFailover; status: QCStatus; rejected?: boolean; error?: string;
  generationSeconds?: number; seed: number; createdAt: number;
};
export type StudioShot = {
  id: string; prompt: string; dialogue?: string; firstFrame: string; lastFrame: string;
  durationSeconds: number; resolution: "720p" | "1080p"; aspectRatio: "16:9" | "9:16"; cameraMotion?: string;
  activeTakeIndex: number; takes: StudioTake[];
};
export type StudioSequence = {
  videoUrl: string;
  saved: boolean;
  jobId?: string;
  durationSeconds?: number;
  soundtrack?: SoundtrackTrack;
  voiceover?: SoundtrackTrack;
  hookCheckId?:string;
  hookReport?:HookReport;
  shotIds?:string[];
};
export type PendingStudioSequence = {jobId:string; hookCheckId:string; durationSeconds:number; shotIds:string[];
  soundtrack?:SoundtrackTrack; voiceover?:SoundtrackTrack};


export type ProjectState = {
  studioDraft: typeof DEFAULT_STUDIO_DRAFT;
  setStudioDraft: Dispatch<SetStateAction<typeof DEFAULT_STUDIO_DRAFT>>;
  scriptDraft: typeof DEFAULT_SCRIPT_DRAFT;
  setScriptDraft: Dispatch<SetStateAction<typeof DEFAULT_SCRIPT_DRAFT>>;
  musicDraft: typeof DEFAULT_MUSIC_DRAFT;
  setMusicDraft: Dispatch<SetStateAction<typeof DEFAULT_MUSIC_DRAFT>>;
  poolRate: number; setPoolRate: (rate: number) => void;
  sequenceSoundtrack: string; setSequenceSoundtrack: (id: string) => void;
  studioBusy: boolean; setStudioBusy: (busy: boolean) => void;
  sequenceBusy: boolean; setSequenceBusy: (busy: boolean) => void;
  studioClips: StudioShot[];
  setStudioClips: React.Dispatch<React.SetStateAction<StudioShot[]>>;
  watermark: WatermarkConfig;
  setWatermark: (value: WatermarkConfig) => void;
  exportResolution: "720p" | "4k";
  /** Story Frames work made inside this film, saved with it. */
  storyFrames: Record<string, any>;
  setStoryFrames: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  setExportResolution: (value: "720p" | "4k") => void;
  studioSequence: StudioSequence | null;
  pendingStudioSequence?: PendingStudioSequence;
  setPendingStudioSequence: (sequence:PendingStudioSequence | undefined)=>void;
  setStudioSequence: Dispatch<SetStateAction<StudioSequence | null>>;
  // Title step
  topic: string;
  setTopic: (t: string) => void;
  customTitle: string;
  setCustomTitle: (t: string) => void;
  titles: TitleCandidate[];
  setTitles: (t: TitleCandidate[]) => void;
  seo: SeoInsights | null;
  setSeo: (s: SeoInsights | null) => void;
  selectedTitle: string | null;
  setSelectedTitle: (t: string | null) => void;
  // Script step
  scriptSections: ScriptSection[];
  setScriptSections: (s: ScriptSection[]) => void;
  scriptMeta: { words: number; minutes: number; retention: number } | null;
  setScriptMeta: (m: { words: number; minutes: number; retention: number } | null) => void;
  // Visuals step
  visualScenes: VisualScene[];
  setVisualScenes: (s: VisualScene[]) => void;
  visualBible: VisualBible | null;
  setVisualBible: (b: VisualBible | null) => void;
  visualCount: number;
  setVisualCount: (n: number) => void;
  visualStyle: string;
  setVisualStyle: (s: string) => void;
  visualAspectRatio: string;
  setVisualAspectRatio: (s: string) => void;
  visualQuality: string;
  setVisualQuality: (s: string) => void;
  visualMotion: string;
  setVisualMotion: (s: string) => void;
  visualAmbiance: string;
  setVisualAmbiance: (s: string) => void;
  visualCamera: string;
  setVisualCamera: (s: string) => void;
  visualEngine: string;
  setVisualEngine: (s: string) => void;
  visualPalette: string;
  setVisualPalette: (s: string) => void;
  // Video step
  imagePrompt: string;
  setImagePrompt: (s: string) => void;
  musicPrompt: string;
  setMusicPrompt: (s: string) => void;
  voice: string;
  setVoice: (s: string) => void;
  voiceEmotion: NarrationEmotion;
  setVoiceEmotion: (emotion: NarrationEmotion) => void;
  videoUrl: string | null;
  setVideoUrl: (s: string | null) => void;
  voiceoverTracks: SoundtrackTrack[];
  setVoiceoverTracks: Dispatch<SetStateAction<SoundtrackTrack[]>>;
  sequenceVoiceover: string; setSequenceVoiceover: (id: string) => void;
  soundtrackTracks: SoundtrackTrack[];
  setSoundtrackTracks: Dispatch<SetStateAction<SoundtrackTrack[]>>;
  soundtrackRun: MutableRefObject<symbol | null>;
  audioDuration: number;
  setAudioDuration: (n: number) => void;
  resetProject: () => void;
  resetNonce: number;
};

const STORAGE_KEY = "vidforge_project_state_v1";
export const PROJECT_STORAGE_KEY = STORAGE_KEY;

const readSavedProject = (): Partial<ProjectState> => {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}") as Partial<ProjectState>;
  } catch {
    return {};
  }
};

export const ProjectProvider = ({ children, onPersist }: { children: ReactNode; onPersist?: (state: Record<string, unknown>) => void }) => {
  const saved = useMemo(readSavedProject, []);
  const loaded = useRef(false);
  const [studioDraft, setStudioDraft] = useState({ ...DEFAULT_STUDIO_DRAFT, ...saved.studioDraft });
  const [scriptDraft, setScriptDraft] = useState({ ...DEFAULT_SCRIPT_DRAFT, ...saved.scriptDraft });
  const [musicDraft, setMusicDraft] = useState({ ...DEFAULT_MUSIC_DRAFT, ...saved.musicDraft });
  const [poolRate, setPoolRate] = useState(saved.poolRate ?? 2.5);
  const [sequenceVoiceover, setSequenceVoiceover] = useState(saved.sequenceVoiceover ?? "");
  const [voiceoverTracks, setVoiceoverTracks] = useState<SoundtrackTrack[]>(saved.voiceoverTracks ?? []);
  const [sequenceSoundtrack, setSequenceSoundtrack] = useState(saved.sequenceSoundtrack ?? "");
  const [studioBusy, setStudioBusy] = useState(false);
  const [sequenceBusy, setSequenceBusy] = useState(false);
  const [topic, setTopic] = useState(saved.topic ?? "");
  const [customTitle, setCustomTitle] = useState(saved.customTitle ?? "");
  const [titles, setTitles] = useState<TitleCandidate[]>(saved.titles ?? []);
  const [seo, setSeo] = useState<SeoInsights | null>(saved.seo ?? null);
  const [selectedTitle, setSelectedTitle] = useState<string | null>(saved.selectedTitle ?? null);
  const [scriptSections, setScriptSections] = useState<ScriptSection[]>(saved.scriptSections ?? []);
  const [scriptMeta, setScriptMeta] = useState<ProjectState["scriptMeta"]>(saved.scriptMeta ?? null);
  const [visualScenes, setVisualScenes] = useState<VisualScene[]>(saved.visualScenes ?? []);
  const [visualBible, setVisualBible] = useState<VisualBible | null>((saved as any).visualBible ?? null);
  const [visualCount, setVisualCount] = useState(saved.visualCount ?? 80);
  const [visualStyle, setVisualStyle] = useState(saved.visualStyle ?? "Cinematic");
  const [visualAspectRatio, setVisualAspectRatio] = useState(saved.visualAspectRatio ?? "16:9");
  const [visualQuality, setVisualQuality] = useState(saved.visualQuality ?? "HD");
  const [visualMotion, setVisualMotion] = useState(saved.visualMotion ?? "Static");
  const [visualAmbiance, setVisualAmbiance] = useState(saved.visualAmbiance ?? "Neutral & Realistic");
  const [visualCamera, setVisualCamera] = useState(saved.visualCamera ?? "Epic Wide Shot (Scale)");
  const [visualEngine, setVisualEngine] = useState(saved.visualEngine ?? "IMAX Hollywood Quality");
  const [visualPalette, setVisualPalette] = useState(saved.visualPalette ?? "Teal & Tangerine");
  const [imagePrompt, setImagePrompt] = useState(saved.imagePrompt ?? "Cinematic close-up portrait of a narrator, soft lighting, 4k");
  const [musicPrompt, setMusicPrompt] = useState(saved.musicPrompt ?? "Cinematic ambient background music, soft and atmospheric");
  const [voice, setVoice] = useState(narrationVoice(saved.voice));
  const [voiceEmotion, setVoiceEmotion] = useState(normalizeNarrationEmotion(saved.voiceEmotion));
  const [videoUrl, setVideoUrl] = useState<string | null>(saved.videoUrl ?? null);
  // Older single-clip records have no takes; drop them rather than crash.
  const [studioClips, setStudioClips] = useState<StudioShot[]>(
    (saved.studioClips ?? []).filter((s: Partial<StudioShot>) => Array.isArray(s?.takes)));
  const [watermark, setWatermark] = useState<WatermarkConfig>(saved.watermark ?? defaultWatermark);
  const [exportResolution, setExportResolution] = useState<"720p" | "4k">(saved.exportResolution === "4k" ? "4k" : "720p");
  const [pendingStudioSequence,setPendingStudioSequence] = useState(saved.pendingStudioSequence);
  const [studioSequence, setStudioSequence] = useState<StudioSequence | null>(saved.studioSequence ?? null);
  const [storyFrames, setStoryFrames] = useState<Record<string, any>>(saved.storyFrames ?? {});
  const [soundtrackTracks, setSoundtrackTracks] = useState<SoundtrackTrack[]>(() =>
    (saved.soundtrackTracks ?? []).map((track) => track.status === "generating"
      ? { ...track, status: "error", error: "Generation was interrupted. Check the saved library before generating again." }
      : track));
  const soundtrackRun = useRef<symbol | null>(null);
  const [audioDuration, setAudioDuration] = useState<number>(saved.audioDuration ?? 0);
  const [resetNonce, setResetNonce] = useState(0);

  const resetProject = () => {
    soundtrackRun.current = null;
    setStudioDraft(DEFAULT_STUDIO_DRAFT); setScriptDraft(DEFAULT_SCRIPT_DRAFT); setMusicDraft(DEFAULT_MUSIC_DRAFT);
    setPoolRate(2.5); setSequenceSoundtrack("");
    setTopic("");
    setCustomTitle("");
    setTitles([]);
    setSeo(null);
    setSelectedTitle(null);
    setScriptSections([]);
    setScriptMeta(null);
    setVisualScenes([]);
    setVisualBible(null);
    setVisualCount(80);
    setVisualStyle("Cinematic");
    setVisualAspectRatio("16:9");
    setVisualQuality("HD");
    setVisualMotion("Static");
    setVisualAmbiance("Neutral & Realistic");
    setVisualCamera("Epic Wide Shot (Scale)");
    setVisualEngine("IMAX Hollywood Quality");
    setVisualPalette("Teal & Tangerine");
    setImagePrompt("Cinematic close-up portrait of a narrator, soft lighting, 4k");
    setMusicPrompt("Cinematic ambient background music, soft and atmospheric");
    setVoice(defaultVoice);
    setVoiceEmotion("neutral");
    setVideoUrl(null);
    setStudioClips([]);
    setStudioSequence(null);
    setPendingStudioSequence(undefined);
    setWatermark(defaultWatermark);
    setExportResolution("720p");
    setStoryFrames({});
    setSoundtrackTracks([]); setVoiceoverTracks([]); setSequenceVoiceover("");
    setAudioDuration(0);
    try { window.localStorage.removeItem(STORAGE_KEY); } catch {}
    setResetNonce((n) => n + 1);
  };

  useEffect(() => {
    const snapshot = {
      studioDraft, scriptDraft, musicDraft, poolRate, sequenceSoundtrack, sequenceVoiceover, voiceoverTracks,
      topic, customTitle, titles, seo, selectedTitle, scriptSections, scriptMeta,
      visualScenes, visualBible, visualCount, visualStyle, visualAspectRatio, visualQuality, visualMotion,
      visualAmbiance, visualCamera, visualEngine, visualPalette,
      imagePrompt, musicPrompt, voice, voiceEmotion, videoUrl, soundtrackTracks,
      audioDuration, studioClips, studioSequence, pendingStudioSequence, watermark, exportResolution, storyFrames,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    // What was just loaded is already saved; only later changes go to the open project.
    if (loaded.current) onPersist?.(snapshot); else loaded.current = true;
  }, [studioDraft, scriptDraft, musicDraft, poolRate, sequenceSoundtrack, sequenceVoiceover, voiceoverTracks, topic, customTitle, titles, seo, selectedTitle, scriptSections, scriptMeta, visualScenes, visualBible, visualCount, visualStyle, visualAspectRatio, visualQuality, visualMotion, visualAmbiance, visualCamera, visualEngine, visualPalette, imagePrompt, musicPrompt, voice, voiceEmotion, videoUrl, soundtrackTracks, audioDuration, studioClips, studioSequence, pendingStudioSequence, watermark, exportResolution, storyFrames]);

  return (
    <Ctx.Provider value={{
      studioDraft, setStudioDraft, scriptDraft, setScriptDraft, musicDraft, setMusicDraft, poolRate, setPoolRate,
      sequenceSoundtrack, setSequenceSoundtrack, studioBusy, setStudioBusy, sequenceBusy, setSequenceBusy,
      studioClips, setStudioClips, studioSequence, setStudioSequence, pendingStudioSequence, setPendingStudioSequence, watermark, setWatermark, exportResolution, setExportResolution, storyFrames, setStoryFrames,
      topic, setTopic, customTitle, setCustomTitle, titles, setTitles, seo, setSeo,
      selectedTitle, setSelectedTitle,
      scriptSections, setScriptSections, scriptMeta, setScriptMeta,
      visualScenes, setVisualScenes, visualBible, setVisualBible,
      visualCount, setVisualCount, visualStyle, setVisualStyle,
      visualAspectRatio, setVisualAspectRatio, visualQuality, setVisualQuality, visualMotion, setVisualMotion,
      visualAmbiance, setVisualAmbiance, visualCamera, setVisualCamera, visualEngine, setVisualEngine, visualPalette, setVisualPalette,
      imagePrompt, setImagePrompt, musicPrompt, setMusicPrompt, voice, setVoice, voiceEmotion, setVoiceEmotion,
      videoUrl, setVideoUrl,
      soundtrackTracks, setSoundtrackTracks, soundtrackRun, voiceoverTracks, setVoiceoverTracks, sequenceVoiceover, setSequenceVoiceover,
      audioDuration, setAudioDuration,
      resetProject,
      resetNonce,
    }}>
      {children}
    </Ctx.Provider>
  );
};

export const useProject = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useProject must be used within ProjectProvider");
  return v;
};
/** Editable drafts survive route changes and reloads; transient activity is not persisted. */
export function useDraftField<T, K extends keyof T>(draft: T, setDraft: Dispatch<SetStateAction<T>>, key: K): [T[K], Dispatch<SetStateAction<T[K]>>] {
  return [draft[key], (value) => setDraft((previous) => ({ ...previous, [key]: typeof value === "function" ? (value as (old: T[K]) => T[K])(previous[key]) : value }))];
}
