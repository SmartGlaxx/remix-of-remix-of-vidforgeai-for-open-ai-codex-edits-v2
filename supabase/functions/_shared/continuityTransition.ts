export const continuityTransitions = ["cut", "fade_black", "fade_white"] as const;
export type ContinuityTransition = typeof continuityTransitions[number];

const fadeColor = { fade_black: "black", fade_white: "white" } as const;

// Put the two halves on their own shots so transitions survive section assembly.
export function continuityFades(transition: ContinuityTransition | undefined, enteringFallback: boolean, leavingForFallback: boolean) {
  if (!transition || transition === "cut") return {};
  const color = fadeColor[transition];
  return {
    ...(enteringFallback ? { fade_in: color } : {}),
    ...(leavingForFallback ? { fade_out: color } : {}),
  };
}
