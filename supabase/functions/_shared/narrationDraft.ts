// Shared narration drafting rules. Keep pure so the browser and Edge function agree.
export const NARRATION_WORDS_PER_MINUTE = 140;
export const MIN_NARRATION_WORDS = 20;
export const MAX_NARRATION_WORDS = 560;
export const MIN_NARRATION_SECONDS = 10;
export const MAX_NARRATION_SECONDS = 240;

export type NarrationTarget =
  | { mode: "words"; value: number }
  | { mode: "seconds"; value: number };

export function targetWordCount(target: NarrationTarget) {
  return target.mode === "words"
    ? target.value
    : Math.round(target.value * NARRATION_WORDS_PER_MINUTE / 60);
}

export function estimatedNarrationSeconds(words: number) {
  return Math.round(words * 60 / NARRATION_WORDS_PER_MINUTE);
}

export function formatNarrationDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

// A narration draft is accepted when it lands within 10% of the requested length, either way.
export const NARRATION_TOLERANCE = 0.1;

export function narrationWordBounds(words: number) {
  return {
    min: Math.round(words * (1 - NARRATION_TOLERANCE)),
    max: Math.round(words * (1 + NARRATION_TOLERANCE)),
  };
}

export function withinNarrationTolerance(actual: number, words: number) {
  const { min, max } = narrationWordBounds(words);
  return actual >= min && actual <= max;
}
