// An exposure sheet holds each supplied cel for a whole number of frames.
export function compileExposureSheet<T>(poses: readonly { cel: T; frames: number }[], fps = 24) {
  if (!poses.length || !Number.isFinite(fps) || fps <= 0) throw new Error("Missing cel sequence or frame rate");
  let total = 0;
  const exposures = poses.map(({cel, frames}) => {
    if (!Number.isSafeInteger(frames) || frames < 1) throw new Error("Invalid cel exposure");
    total += frames;
    return { cel, end: total };
  });
  return {
    duration: total / fps,
    celAt(seconds: number) {
      const frame = Math.max(0, Math.min(total - 1, Math.floor(seconds * fps)));
      return exposures.find(exposure => frame < exposure.end)!.cel;
    },
  };
}
