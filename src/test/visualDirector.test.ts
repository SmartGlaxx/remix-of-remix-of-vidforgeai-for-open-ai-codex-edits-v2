import { describe, expect, it } from "vitest";
import { audioDirection, insertEndKeyframes, loneSceneShots, validateVisualPlan, executionSteps, narrationLines, keyframeClips, type ShotGuide, type VisualDirectorPlan } from "../../supabase/functions/_shared/visualDirector";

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
    const steps = executionSteps(p);
    expect(steps.map((s) => s.kind)).toEqual(["generate", "edit", "edit"]);
    expect(steps[0].prompt).toContain("flat");
    expect(steps[1].prompt).toContain("Preserve this exact visual style: flat");
    expect(steps[2].prompt).toContain("Preserve this exact visual style: flat");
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
  it("requires two images per scene", () => {
    const p = plan([shot(1, "new_canvas", lines[0]), shot(2, "edit_previous", lines[1]), shot(3, "new_canvas", lines[2], "street")]);
    expect(validateVisualPlan(p, lines).join()).toMatch(/Shot 3 opens a scene with only one image/);
  });
  it("animates each scene pair with the previous end as the next start, never across a cut", () => {
    const p = plan([shot(1, "new_canvas", lines[0]), shot(2, "edit_previous", lines[1]), shot(3, "edit_previous", lines[2]),
      shot(4, "new_canvas", "x", "street"), shot(5, "edit_previous", "y", "street")]);
    expect(keyframeClips(p).map((c) => [c.start, c.end])).toEqual([[1, 2], [2, 3], [4, 5]]);
  });
  it("requires a sound cue on every clip only when clips keep their own sound", () => {
    const silent = plan([shot(1, "new_canvas", lines[0]), shot(2, "edit_previous", lines[1]), shot(3, "edit_previous", lines[2])]);
    expect(validateVisualPlan(silent, lines, "narration")).toEqual([]);
    expect(validateVisualPlan(silent, lines, "mixed").join()).toMatch(/Shot 2 needs a sound cue/);
    expect(validateVisualPlan(silent, lines, "in_video").join()).toMatch(/Shot 3 needs a sound cue/);
  });
  it("sends sound cues to the video model only for in-video and mixed audio", () => {
    const cued = (mode: "narration" | "in_video" | "mixed") => ({ ...plan([shot(1, "new_canvas", lines[0]), { ...shot(2, "edit_previous", lines[1]), sound_cue: "Pen scratching on paper." }]), audio_mode: mode });
    expect(keyframeClips(cued("narration"))[0].prompt).not.toContain("Sound:");
    expect(keyframeClips(cued("in_video"))[0].prompt).toContain("Sound: Pen scratching on paper.");
    expect(keyframeClips(cued("mixed"))[0].prompt).toContain("Sound: Pen scratching on paper.");
  });
  it("tells the planner who is heard in each audio method", () => {
    expect(audioDirection("narration")).toMatch(/silent clips/);
    expect(audioDirection("in_video")).toMatch(/no narrator/);
    expect(audioDirection("mixed")).toMatch(/must not speak/);
  });
  it("repairs a one-picture scene by inserting its end keyframe and renumbering the chain", () => {
    const p = plan([shot(1, "new_canvas", lines[0]), shot(2, "new_canvas", lines[1], "street"), shot(3, "new_canvas", lines[2], "bank"), shot(4, "edit_previous", lines[2], "bank")]);
    expect(loneSceneShots(p)).toEqual([1, 2]);
    const end = { ...shot(9, "new_canvas", "wrong line", "wrong place"), image_prompt: "He reaches the table.", locked_invariants: [] };
    const fixed = insertEndKeyframes(p, [{ after_shot_index: 1, guide: end }, { after_shot_index: 2, guide: end }, { after_shot_index: 3, guide: end }]);
    expect(fixed.shots.map((s) => [s.shot_index, s.generation_mode, s.source_shot_index, s.location_id])).toEqual([
      [1, "new_canvas", null, "study"], [2, "edit_previous", 1, "study"], [3, "new_canvas", null, "street"], [4, "edit_previous", 3, "street"], [5, "new_canvas", null, "bank"], [6, "edit_previous", 5, "bank"]]);
    expect(fixed.shots[1].image_prompt).toBe("Edit this exact image. He reaches the table.");
    expect(validateVisualPlan(fixed, lines)).toEqual([]);
    expect(keyframeClips(fixed).map((c) => [c.start, c.end])).toEqual([[1, 2], [3, 4], [5, 6]]);
  });
  it("splits narration into sentences", () => {
    expect(narrationLines(lines.join(" "))).toEqual(lines);
  });
});
