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
  const audioOffset = Math.max(0, Math.ceil(transition * whiteboardFps - 1e-9)) / whiteboardFps;
  const hold = scene.passage_audio && scene.audio_end != null ? 0 : .4;
  const duration = Math.ceil((audioOffset + Math.max(naturalSeconds, drawingSeconds) + hold) * whiteboardFps - 1e-9) / whiteboardFps;
  return { audioOffset, narrationSeconds: silent ? 0 : naturalSeconds, duration };
}
