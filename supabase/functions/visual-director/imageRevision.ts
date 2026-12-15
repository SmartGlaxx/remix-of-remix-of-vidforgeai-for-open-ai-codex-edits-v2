import type { VisualDirectorPlan } from "../_shared/visualDirector.ts";

/** A highlighted rectangle in fractions of the picture: x, y from the top-left corner. */
export type PictureRegion = { x: number; y: number; w: number; h: number };
type Point = { x: number; y: number };
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Turns a drag on the displayed picture into a region; a click or a sliver is not a highlight. */
export function regionFromDrag(start: Point, end: Point, box: { left: number; top: number; width: number; height: number }): PictureRegion | null {
  if (!(box.width > 0) || !(box.height > 0)) return null;
  const x1 = clamp((Math.min(start.x, end.x) - box.left) / box.width), x2 = clamp((Math.max(start.x, end.x) - box.left) / box.width);
  const y1 = clamp((Math.min(start.y, end.y) - box.top) / box.height), y2 = clamp((Math.max(start.y, end.y) - box.top) / box.height);
  if (x2 - x1 < 0.02 || y2 - y1 < 0.02) return null;
  return { x: round(x1), y: round(y1), w: round(x2 - x1), h: round(y2 - y1) };
}

/** Says where the highlight is in words and percentages, since the image model reads text, not pixels. */
export function describeRegion(r: PictureRegion) {
  const pct = (n: number) => Math.round(n * 100);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const col = cx < 1 / 3 ? "left" : cx > 2 / 3 ? "right" : "centre";
  const row = cy < 1 / 3 ? "top" : cy > 2 / 3 ? "bottom" : "middle";
  const where = row === "middle" && col === "centre" ? "centre" : row === "middle" ? `${col} side` : `${row} ${col}`;
  return `the ${where} of the frame, a rectangle from ${pct(r.x)}% to ${pct(r.x + r.w)}% of the width measured from the left edge and from ${pct(r.y)}% to ${pct(r.y + r.h)}% of the height measured from the top edge`;
}

/** Corrections edit the displayed image, never re-create its scene from scratch. */
export function imageRevisionPrompt(style: string, changes: string, region?: PictureRegion) {
  const target = region ? `\nThe owner highlighted what these corrections refer to: ${describeRegion(region)}. Apply the corrections to the object or person inside that area and leave everything outside it pixel-for-pixel unchanged. Do not draw the highlight, a box or an outline.` : "";
  return `Edit this exact image. Apply only these requested corrections:\n${changes.trim()}${target}\nPreserve all unrequested details, character identity, scene layout, camera and lighting. Preserve this exact visual style: ${style}. Return exactly one borderless full-frame image, never grids, panels, comparisons or text.`;
}

/** Stop at independent scenes; only descendants of the replaced keyframe need rebuilding. */
export function affectedPictureIds(plan: VisualDirectorPlan, picture: number): number[] {
  const affected = new Set([picture]);
  for (const shot of plan.shots) {
    if (shot.generation_mode === "edit_previous" && shot.source_shot_index != null && affected.has(shot.source_shot_index)) affected.add(shot.shot_index);
  }
  return [...affected];
}
