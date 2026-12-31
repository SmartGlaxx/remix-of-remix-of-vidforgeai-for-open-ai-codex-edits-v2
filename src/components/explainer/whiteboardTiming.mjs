import { paintsWhiteboardTransition, whiteboardTransitionSeconds } from "./whiteboardTransitions.mjs";

export const whiteboardFps = 30;

export function whiteboardSceneTiming(naturalSeconds, scene, hasPrevious, silent = false, drawingSeconds = 0) {
  if (!Number.isFinite(naturalSeconds) || naturalSeconds <= 0) {
    throw new Error("Whiteboard narration has an unreadable duration.");
  }
  const effect = scene.edit?.effect;
  const authored = scene.edit?.seconds;
  const transition = hasPrevious && paintsWhiteboardTransition(effect)
    ? Math.max(0, Number.isFinite(authored) ? authored : whiteboardTransitionSeconds(effect, whiteboardFps)) : 0;
  const audioOffset = silent ? 0 : Math.floor(Math.min(.25, transition) * whiteboardFps) / whiteboardFps;
  const narrationSeconds = silent ? 0 : naturalSeconds;
  const hold = silent ? .5 : scene.passage_audio && scene.audio_end != null ? 0 : .2;
  const duration = Math.ceil((audioOffset + Math.max(narrationSeconds, drawingSeconds) + hold) * whiteboardFps - 1e-9) / whiteboardFps;
  return { audioOffset, narrationSeconds, duration };
}

export function whiteboardDurationError({selected_duration_seconds:selected, narration_seconds:narration, final_duration_seconds:final}, scenes) {
  if ([selected,narration,final].every(Number.isFinite) && selected > 0 && narration >= 0 && final > 0
    && final <= narration+.5*scenes+2 && final <= selected*1.1+1e-8) return;
  const seconds = value => Number.isFinite(value) ? `${value.toFixed(2)}s` : "unavailable";
  return `Whiteboard duration check failed: selected ${seconds(selected)}, narration ${seconds(narration)}, final ${seconds(final)}. The export exceeds its duration budget or timing could not be verified.`;
}
