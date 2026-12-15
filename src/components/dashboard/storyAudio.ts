import type { StoryAudioMode } from "../../../supabase/functions/_shared/visualDirector";
export type { StoryAudioMode };

/** Narration-only clips are silent; native and mixed clips keep LTX speech and sound effects. */
export function clipAudioEnabled(mode: StoryAudioMode) {
  return mode !== "narration";
}

export function needsNarration(mode: StoryAudioMode) {
  return mode !== "in_video";
}
