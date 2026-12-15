import { expect, it } from "vitest";
import { affectedPictureIds, imageRevisionPrompt } from "../../supabase/functions/visual-director/imageRevision";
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