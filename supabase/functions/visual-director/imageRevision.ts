import type { VisualDirectorPlan } from "../_shared/visualDirector.ts";

/** Corrections edit the displayed image, never re-create its scene from scratch. */
export function imageRevisionPrompt(style: string, changes: string) {
  return `Edit this exact image. Apply only these requested corrections:\n${changes.trim()}\nPreserve all unrequested details, character identity, scene layout, camera and lighting. Preserve this exact visual style: ${style}. Return exactly one borderless full-frame image, never grids, panels, comparisons or text.`;
}

/** Stop at independent scenes; only descendants of the replaced keyframe need rebuilding. */
export function affectedPictureIds(plan: VisualDirectorPlan, picture: number): number[] {
  const affected = new Set([picture]);
  for (const shot of plan.shots) {
    if (shot.generation_mode === "edit_previous" && shot.source_shot_index != null && affected.has(shot.source_shot_index)) affected.add(shot.shot_index);
  }
  return [...affected];
}