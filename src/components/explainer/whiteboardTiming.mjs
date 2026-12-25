export const whiteboardFps = 30;

export function whiteboardSceneTiming(naturalSeconds, scene, hasPrevious, silent = false) {
  if (!Number.isFinite(naturalSeconds) || naturalSeconds <= 0) {
    throw new Error("Whiteboard narration has an unreadable duration.");
  }
  const effect = scene.edit?.effect;
  const transition = hasPrevious && (effect === "board_pan" || effect === "board_erase")
    ? Math.max(0, scene.edit.seconds ?? 0) : 0;
  const audioOffset = Math.ceil(transition * whiteboardFps) / whiteboardFps;
  const duration = Math.ceil((audioOffset + naturalSeconds + .4) * whiteboardFps) / whiteboardFps;
  return { audioOffset, narrationSeconds: silent ? 0 : naturalSeconds, duration };
}
