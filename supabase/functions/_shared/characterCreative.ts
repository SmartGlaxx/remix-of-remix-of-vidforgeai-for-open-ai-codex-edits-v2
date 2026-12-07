import type { DirectedChapter } from "./automaticDirection.ts";
import { narrationFramePlan } from "./narratedCuts.ts";

export const animationDensities = [10, 15, 20, 25, 30] as const;
export type FilmStyle = "animated" | "mixed" | "talking";
export type StillMotion = "push" | "pan" | "hold";
export type FilmImage = { path: string; url?: string };

export function mixedChapter(plan: DirectedChapter, seconds: number, density: number): DirectedChapter {
  const timeline = narrationFramePlan(plan.shots.map(shot => shot.line), seconds);
  let remaining = Math.floor(timeline.reduce((sum, frames) => sum + frames, 0) * density / 60);
  const animated = new Set<number>();
  const ranked = plan.shots.map((shot, index) => ({ shot, index })).sort((a, b) =>
    (b.shot.direction.animation_priority ?? 1) - (a.shot.direction.animation_priority ?? 1) || a.index - b.index);
  for (const { index } of ranked) {
    if (timeline[index] > remaining) continue;
    animated.add(index);
    remaining -= timeline[index];
  }
  return { ...plan, shots: plan.shots.map((shot, index) => ({
    ...shot, transition: "cut", direction: { ...shot.direction, continuity: "independent",
      narration_frames: timeline[index],
      still_motion: animated.has(index) ? undefined : shot.direction.still_motion ?? "push" },
  })) };
}

export function filmImagePrompt(brief: string, talking: boolean) {
  return (talking
    ? "Create one straight-on waist-up or chest-up presenter portrait, a single subject, eyes toward camera, face evenly lit and mouth fully visible. Place microphones below the face. Preserve the requested news desk, microphone or podium setting. Landscape 16:9 safe crop. No text, logos, panels, or extra people."
    : "Create one cohesive wide opening frame for this production. Show the main cast specified in the brief in a single scene, with distinct faces, silhouettes and wardrobe. Use the requested visual style. Include an on-camera presenter only if the brief asks for one. No collage, extra characters, logos or text.")
    + "\n\nProduction brief: " + brief;
}
