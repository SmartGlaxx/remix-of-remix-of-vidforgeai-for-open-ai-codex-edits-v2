import { describe, expect, it } from "vitest";
import { validateVisualPlan, executionSteps, narrationLines, type ShotGuide, type VisualDirectorPlan } from "../../supabase/functions/_shared/visualDirector";

const shot = (n: number, mode: "new_canvas" | "edit_previous", line: string, loc = "study"): ShotGuide => ({
  shot_index: n, narration_line: line, location_id: loc, generation_mode: mode,
  source_shot_index: mode === "edit_previous" ? n - 1 : null,
  camera: { framing: "medium", angle: "eye_level", camera_motion: "static" },
  locked_invariants: mode === "edit_previous" ? ["room"] : [],
  delta_action: { subject_pose_change: "", relative_distance: "", prop_states: [] },
  motion_direction: "walks forward", needs_motion: true,
  image_prompt: mode === "edit_previous" ? "Edit this exact image. He sits." : "A study room.",
});
const lines = ["He walks to the table.", "He writes.", "He closes the book."];
const plan = (shots: ShotGuide[]): VisualDirectorPlan => ({ title: "t", visual_style: "flat", shots });

describe("visual director continuity", () => {
  it("accepts a chained same-room plan and routes later shots to edits", () => {
    const p = plan([shot(1, "new_canvas", lines[0]), shot(2, "edit_previous", lines[1]), shot(3, "edit_previous", lines[2])]);
    expect(validateVisualPlan(p, lines)).toEqual([]);
    expect(executionSteps(p).map((s) => s.kind)).toEqual(["generate", "edit", "edit"]);
  });
  it("rejects a fresh canvas in the same room", () => {
    const p = plan([shot(1, "new_canvas", lines[0]), shot(2, "new_canvas", lines[1]), shot(3, "edit_previous", lines[2])]);
    expect(validateVisualPlan(p, lines).join()).toMatch(/edit the previous image/);
  });
  it("rejects editing into a different location and a first-shot edit", () => {
    expect(validateVisualPlan(plan([shot(1, "edit_previous", lines[0])]), [lines[0]]).join()).toMatch(/Shot 1 must be a new canvas/);
    const p = plan([shot(1, "new_canvas", lines[0]), shot(2, "edit_previous", lines[1], "street")]);
    expect(validateVisualPlan(p, lines.slice(0, 2)).join()).toMatch(/different location/);
  });
  it("rejects uncovered narration", () => {
    expect(validateVisualPlan(plan([shot(1, "new_canvas", lines[0])]), lines).length).toBeGreaterThan(0);
  });
  it("splits narration into sentences", () => {
    expect(narrationLines(lines.join(" "))).toEqual(lines);
  });
});
