import { normalizeNarrationEmotion, type NarrationEmotion } from "./narrationEmotion.ts";
import type { Film, Shot } from "./filmEngine.ts";
import type { Assembly } from "./filmWorkflow.ts";

export const ACTIVE_TAKE_STATES = ["pending", "submitting", "checking", "queued", "generating", "saving"] as const;
export type FilmTake = {
  id: string;
  film_id: string;
  shot_id: string;
  owner_id: string;
  request_id: string;
  animation_id?: string | null;
  state: string;
  video_path?: string | null;
  action: string;
  motion_prompt?: string | null;
  error?: string | null;
  created_at: string;
  narration?: { emotion: NarrationEmotion; tone_only?: boolean; started?: boolean; path?: string; seconds?: number } | null;
};

export function existingTakeNarration(shot: Shot) {
  const audio = shot.direction?.scene_audio;
  return audio && { ...audio, emotion: normalizeNarrationEmotion(shot.direction?.emotion) };
}

export function canRetakeFilmNarration(film: Film, shot: Shot) {
  return film.preparation?.scene_narration === true && !!shot.line.trim() && !!shot.direction?.scene_audio &&
    (shot.direction.still_motion ? !!shot.direction.scene_render?.video_path : shot.state === "ready" && !!shot.video_path);
}

export function replacementDirection(shot: Shot, instruction: string) {
  const action = instruction.trim() || "Create a distinct visual take of this shot while preserving its story beat and timing.";
  const motion_prompt = shot.direction?.motion_prompt
    ? `${shot.direction.motion_prompt}\nReplacement direction: ${action}`.slice(0, 4000)
    : `${shot.visual}\nPhysical action: ${action}`;
  return { action, motion_prompt };
}

export function shotForTake(shot: Shot, take: Pick<FilmTake, "request_id" | "action" | "motion_prompt">): Shot {
  const replacement = replacementDirection(shot, take.action);
  return {
    ...shot,
    request_id: take.request_id,
    action: replacement.action,
    direction: shot.direction ? {
      ...shot.direction,
      motion_prompt: take.motion_prompt ?? replacement.motion_prompt,
      scene_render: undefined,
    } : undefined,
  };
}

// Keep the previous finished MP4 and every saved clip. Only the assembly that
// contains the accepted shot (or the final music mix) needs to be rebuilt.
export function restartFilmAssembly(film: Film, chapter?: number, version: string = crypto.randomUUID()) {
  const chapters: Assembly[] = (film.stitch_sections ?? film.chapters ?? []).map(assembly => ({ ...assembly }));
  if (chapter === undefined && chapters.length > 1 && !chapters.some(assembly => assembly.key === "final")) {
    chapters.push({ key: "final", indices: chapters.map((_, index) => index), state: "pending" });
  }
  const keys = new Set(chapter !== undefined
    ? [...(film.stitch_sections ? chapters.filter(a=>a.key!=="final" && a.indices.some(i=>film.chapters[chapter].indices.includes(i))).map(a=>a.key) : [`chapter-${chapter}`]), "final"]
    : [chapters.length === 1 ? chapters[0]?.key : "final"]);
  for (const assembly of chapters) {
    if (!keys.has(assembly.key)) continue;
    assembly.state = "pending";
    assembly.version = version;
    delete assembly.job_id;
    delete assembly.output_url;
    delete assembly.error;
  }
  const output_history = [...(film.output_history ?? [])];
  if (film.final_video_path && !output_history.includes(film.final_video_path)) output_history.push(film.final_video_path);
  return { chapters:film.stitch_sections ? film.chapters : chapters, ...(film.stitch_sections && {stitch_sections:chapters}), output_history, state: "assembling", error: null };
}

export function musicForAssembly(film: Film, key: string) {
  const deliverable = key === "final" || (key.startsWith("section-") && film.stitch_sections?.length===1) || (key.startsWith("chapter-") && film.chapters.length === 1);
  return deliverable ? film.music_path ?? undefined : undefined;
}

export function validFilmMusicPath(owner: string, filmId: string, path: string) {
  const escaped = filmId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${owner}/${escaped}/music-[0-9a-f-]{36}\\.(mp3|wav|m4a)$`, "i").test(path);
}
