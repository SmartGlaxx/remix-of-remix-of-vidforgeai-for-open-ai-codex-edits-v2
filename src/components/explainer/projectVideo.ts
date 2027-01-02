import { platformId } from "../../../supabase/functions/_shared/monetizationPlatforms";
import type { HookReport } from "../../../supabase/functions/_shared/hookIntelligence";
import { whiteboardFingerprintOptions, whiteboardOptions } from "./whiteboardMotion";
import { getWhiteboardStyle } from "./whiteboardStyles.mjs";
import { whiteboardTransitionMode } from "./whiteboardTransitions.mjs";
import { narrationFromScenes, type StoryDraft } from "../../../supabase/functions/_shared/explainerPlan";
/** What a project knows about its own video: how to rebuild its draft, what is saved, and when the draft has moved on. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- scene records are open JSON the planner and worker both extend
export type VideoScene = { [key: string]: any };
export type VideoRecord = {
  id: string; format?: string; topic: string; prompt?: string | null; seconds: number; state: string; progress: string; error: string | null;
  thumbnail_path?: string | null;
  story_draft?: StoryDraft | null;
  hook_report?: HookReport | null;
  operation?: string | null; created_at: string; output_path: string | null; scenes?: VideoScene[] | null;
  voice?: string | null; voice_emotion?: string | null; pacing?: string | null; presenter_mode?: string | null; host?: string | null;
  whiteboard_options?: unknown;
  drawing_hand?: string | null; whiteboard_style?: string | null; whiteboard_transition?: string | null; data_look?: string | null; music_config?: { enabled?: boolean } | null; music_brief?: string | null;
  caption_config?: Record<string, any> | null; watermark_config?: Record<string, any> | null; export_resolution?: string | null;
};
export const VIDEO_COLUMNS = "id,format,topic,prompt,seconds,state,progress,output_path,thumbnail_path,error,operation,created_at,voice,voice_emotion,pacing,presenter_mode,host,drawing_hand,whiteboard_style,whiteboard_transition,whiteboard_options,data_look,music_config,music_brief,caption_config,watermark_config,export_resolution,scenes,edit_request,music_path,output_history,story_draft,hook_report";

/** Preserve the signature of old exports while tracking explicit lettering choices. */
export function savedWhiteboardDraftOptions(value: unknown) {
  const options=whiteboardOptions(value);
  return sameDraft(options,whiteboardOptions(null)) ? undefined : whiteboardFingerprintOptions(options);
}

/** The planning signature a manuscript is drafted against; a manuscript is current only while this still matches. */
export function planSignature(input: { title: string; prompt: string; format: string; seconds: number; pacing: string; emotion: string; look?: string | null; narrationMode?: string }) {
  return JSON.stringify([input.title.trim(), input.prompt.trim(), input.format, input.seconds, input.pacing, input.emotion, input.format === "data" ? input.look ?? null : null,
    ...(input.narrationMode === "full_scope" ? ["full_scope"] : [])]);
}

/** Compare meaningful draft values, ignoring surrounding whitespace and JSON key order. */
export function sameDraft(left: unknown, right: unknown): boolean {
  const normalize = (value: unknown): unknown => {
    if (typeof value === "string") return value.trim();
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, normalize(item)]));
    return value;
  };
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}

export function samePlanSignature(left: string | undefined, right: string): boolean {
  if (!left) return false;
  try { return sameDraft(JSON.parse(left), JSON.parse(right)); } catch { return false; }
}

// Files and timings the production worker adds to a scene; a draft carries only the plan.
const PRODUCED = ["audio", "image", "image_url", "image_path", "picture_takes", "saved", "clip_path", "previous_clips", "wordTimings", "timelineSeconds", "narration_seconds", "endImage", "data_timing", "board_timing", "boardRange", "voiceParts", "srt", "edit", "passageRecording", "passage_timing", "passage_audio", "audio_start", "audio_end"];
export function planScene(scene: VideoScene): VideoScene {
  return Object.fromEntries(Object.entries(scene).filter(([key]) => !PRODUCED.includes(key)));
}

/** Rebuilds the editable draft (brief, manuscript, visual and delivery choices) from a submitted video. */
export function formFromVideo(video: VideoRecord, format: string) {
  const pacing = video.pacing || "adaptive";
  const emotion = video.voice_emotion || "neutral";
  const look = format === "data" ? video.data_look || "mixed" : undefined;
  const scenes = (video.scenes ?? []).map(planScene);
  const prompt = video.prompt ?? "";
  const savedStory = video.story_draft;
  const monetizationPlatform = platformId(savedStory?.monetizationPlatform);
  const story = savedStory?.narration !== undefined && scenes.length && scenes.length === savedStory.sceneCount
    ? { ...savedStory, narration: narrationFromScenes(scenes.map(scene => ({ line: scene.line, narrationLead: scene.narrationLead }))) }
    : savedStory;
  return {
    captions: video.caption_config ?? null,
    form: {
      topic: video.topic, prompt, monetizationPlatform, narrationMode: story?.narrationMode, seconds: video.seconds, pacing, emotion,
      voice: video.voice || undefined, mode: video.presenter_mode === "illustrated_host" ? "illustrated_host" : "voice_only",
      host: video.presenter_mode === "illustrated_host" && video.host ? video.host : "auto", music: video.music_config?.enabled !== false,
      ...(format === "whiteboard" ? {
        ...(video.drawing_hand ? { hand: video.drawing_hand } : {}),
        whiteboardStyle: getWhiteboardStyle(video.whiteboard_style).id,
        whiteboardOptions: whiteboardOptions(video.whiteboard_options),
        whiteboardTransition: whiteboardTransitionMode(video.whiteboard_transition),
      } : {}), ...(look ? { look } : {}),
      resolution: video.export_resolution === "4k" ? "4k" : "720p",
      manuscript: scenes.length || story ? { signature: planSignature({ title: video.topic, prompt, format, seconds: video.seconds, pacing, emotion, look, narrationMode:story?.narrationMode }), scenes, ...(video.music_brief ? { musicBrief: video.music_brief } : {}), ...(story ? { story } : {}) } : null,
    },
  };
}

/** What is already saved for one scene of a video in production. */
export function sceneStatus(scene: VideoScene, format?: string) {
  const silent = scene.direction?.sound === "silence";
  return {
    picture: !!(scene.saved || scene.image || scene.image_url || scene.technical || format === "data" && scene.chart?.series?.length),
    narration: !!(scene.saved || scene.audio || silent),
    clip: !!scene.saved,
  };
}

/** How much of a paused video Retry keeps, and how much it still has to make. */
export function retryPlan(video: Pick<VideoRecord, "scenes" | "format">, expected: number) {
  const scenes = video.scenes ?? [];
  const total = Math.max(expected, scenes.length);
  const status = scenes.map((scene) => sceneStatus(scene, video.format));
  const reused = status.filter((item) => item.clip).length;
  const partial = status.filter((item) => !item.clip && (item.picture || item.narration)).length;
  return { total, reused, partial, remaining: total - reused };
}
export function retrySummary(video: Pick<VideoRecord, "scenes" | "format">, expected: number) {
  const plan = retryPlan(video, expected);
  if (!(video.scenes ?? []).length) return "Retry starts again from planning; nothing has been saved yet.";
  return `Retry reuses ${plan.reused} finished ${plan.reused === 1 ? "scene" : "scenes"} and finishes the other ${plan.remaining}${plan.partial ? ` (${plan.partial} already have a picture or narration saved)` : ""}.`;
}

/** A short fingerprint of a draft, so a project can tell whether it changed since its video was made. */
export function draftFingerprint(value: unknown) {
  const text = JSON.stringify(value);
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = (hash * 33 ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}:${hash.toString(36)}`;
}

export const videoStateLabel = (video: Pick<VideoRecord, "state" | "output_path">) =>
  video.state === "done" && video.output_path ? "Finished" : video.state === "attention" ? "Paused" : video.state === "queued" ? "Waiting to start" : video.output_path ? "Updating" : "In production";
