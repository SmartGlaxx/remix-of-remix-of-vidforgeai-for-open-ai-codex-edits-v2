import { expect, it } from "vitest";
import { affectedPictureIds, describeRegion, imageRevisionPrompt, regionFromDrag } from "../../supabase/functions/visual-director/imageRevision";
import type { VisualDirectorPlan } from "../../supabase/functions/_shared/visualDirector";

it("preserves the chosen style and unrequested details in a single-frame edit", () => {
  const prompt = imageRevisionPrompt("Watercolor storybook", " Put the pen in his right hand. ");
  expect(prompt).toContain("Edit this exact image.");
  expect(prompt).toContain("Put the pen in his right hand.");
  expect(prompt).toContain("Preserve all unrequested details");
  expect(prompt).toContain("Preserve this exact visual style: Watercolor storybook");
  expect(prompt).toContain("never grids, panels");
});

it("invalidates only the corrected picture and its dependent chain, not an independent scene", () => {
  const plan = { shots: [
    { shot_index: 1, generation_mode: "new_canvas", source_shot_index: null },
    { shot_index: 2, generation_mode: "edit_previous", source_shot_index: 1 },
    { shot_index: 3, generation_mode: "edit_previous", source_shot_index: 2 },
    { shot_index: 4, generation_mode: "new_canvas", source_shot_index: null },
    { shot_index: 5, generation_mode: "edit_previous", source_shot_index: 4 },
  ] } as VisualDirectorPlan;
  expect(affectedPictureIds(plan, 2)).toEqual([2, 3]);
  expect(affectedPictureIds(plan, 4)).toEqual([4, 5]);
});

it("turns a drag in any direction into a region inside the picture and ignores a click", () => {
  const box = { left: 100, top: 50, width: 600, height: 400 };
  expect(regionFromDrag({ x: 400, y: 250 }, { x: 250, y: 150 }, box)).toEqual({ x: 0.25, y: 0.25, w: 0.25, h: 0.25 });
  expect(regionFromDrag({ x: 640, y: 410 }, { x: 900, y: 900 }, box)).toEqual({ x: 0.9, y: 0.9, w: 0.1, h: 0.1 });
  expect(regionFromDrag({ x: 300, y: 200 }, { x: 302, y: 201 }, box)).toBeNull();
});

it("points the correction at the highlighted area and protects everything outside it", () => {
  const region = { x: 0.6, y: 0.7, w: 0.2, h: 0.2 };
  expect(describeRegion(region)).toContain("bottom right of the frame");
  const prompt = imageRevisionPrompt("Anime", "Make it blue.", region);
  expect(prompt).toContain("from 60% to 80% of the width");
  expect(prompt).toContain("from 70% to 90% of the height");
  expect(prompt).toContain("leave everything outside it pixel-for-pixel unchanged");
  expect(imageRevisionPrompt("Anime", "Make it blue.")).not.toContain("highlighted");
});
