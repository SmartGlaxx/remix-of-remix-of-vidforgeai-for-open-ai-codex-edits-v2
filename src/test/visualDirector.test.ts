import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { audioDirection, insertEndKeyframes, loneSceneShots, MAX_PLANNED_CLIPS, mergeVisualPlanBatches, PLAN_BATCH_BEATS, planBatchContext, splitPlanBeats, terminalSceneShots, validateVisualPlan, executionSteps, narrationLines, keyframeClips, trackObjects, type ShotGuide, type VisualDirectorPlan } from "../../supabase/functions/_shared/visualDirector";
import { completeEndKeyframes } from "../../supabase/functions/visual-director/endKeyframes";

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
  it("adds endings at cuts and the final beat, and reuses the next opening on continuations", () => {
    const p = { ...plan([shot(1, "new_canvas", lines[0]), { ...shot(2, "edit_previous", lines[1]), motion_direction: "starts writing" },
      shot(3, "new_canvas", lines[2], "street")]), paired_10s: true as const };
    const targets = terminalSceneShots(p);
    expect(targets).toEqual([2, 3]);
    const guide = shot(9, "edit_previous", "");
    const fixed = insertEndKeyframes(p, targets.map(after_shot_index=>({after_shot_index,guide})), targets);
    expect(validateVisualPlan(fixed, lines)).toEqual([]);
    const clips = keyframeClips(fixed);
    expect(clips.map(({start,end})=>[start,end])).toEqual([[1,2],[2,3],[4,5]]);
    expect(clips[1].prompt).toContain("starts writing");
    expect(clips.map(({start})=>fixed.shots[start - 1].narration_line)).toEqual(lines);
  });
  it("splits narration into sentences", () => {
    expect(narrationLines(lines.join(" "))).toEqual(lines);
  });
});


describe("object tracking", () => {
  const tracked = () => trackObjects(plan([
    { ...shot(1, "new_canvas", lines[0]), object_ledger: { stationary: [{ object: "The man", position: "doorway, left of frame" }, { object: "red book", position: "closed, centre of the table" }, { object: "lamp", position: "right edge of the table" }], moving: [] } },
    { ...shot(2, "edit_previous", lines[1]), object_ledger: { stationary: [{ object: "lamp", position: "left edge of the table" }], moving: [{ object: "man", from: "somewhere", to: "seated at the table", path: "walks four paces and sits" }] } },
    { ...shot(3, "edit_previous", lines[2]), object_ledger: { stationary: [], moving: [{ object: "red book", from: "", to: "closed, held in his right hand", path: "lifted off the table" }] } },
  ]));
  it("keeps what did not move where it started and starts each move where the object last was", () => {
    const [, two, three] = tracked().shots.map((s) => s.object_ledger!);
    expect(two.moving[0].from).toBe("doorway, left of frame");
    expect(two.stationary).toEqual([{ object: "lamp", position: "right edge of the table" }, { object: "red book", position: "closed, centre of the table" }]);
    expect(three.moving[0].from).toBe("closed, centre of the table");
    expect(three.stationary).toContainEqual({ object: "man", position: "seated at the table" });
    expect(three.stationary.map((o) => o.object)).not.toContain("red book");
  });
  it("tells the picture and the clip what moves and what stays planted", () => {
    const p = tracked();
    const steps = executionSteps(p);
    expect(steps[0].prompt).toContain("Exact placement: The man (doorway, left of frame)");
    expect(steps[1].prompt).toContain("Only these change place: man moves from doorway, left of frame to seated at the table.");
    expect(steps[1].prompt).toContain("These stay exactly where they are, same size and position: lamp (right edge of the table); red book (closed, centre of the table).");
    expect(keyframeClips(p)[0].prompt).toContain("Moving: man goes from doorway, left of frame to seated at the table: walks four paces and sits. Everything else stays planted in place.");
  });
  it("leaves plans made before object tracking unchanged", () => {
    const old = plan([shot(1, "new_canvas", lines[0]), shot(2, "edit_previous", lines[1])]);
    expect(trackObjects(old)).toEqual(old);
    expect(executionSteps(old)[1].prompt).toBe("Edit this exact image. He sits. Preserve this exact visual style: flat.");
  });
});

it("keeps stored cast identities in keyframes, revisions, and motion while expressions change", () => {
  const p: VisualDirectorPlan = {
    ...plan([
      { ...shot(1, "new_canvas", lines[0]), cast_ids: ["A"] },
      { ...shot(2, "edit_previous", lines[0]), cast_ids: ["A", "B"], motion_direction: "Ada smiles as B walks in." },
    ]),
    stick_figures: { preset: "sculpted-3d", world: "preset", cast: [
      { id: "A", name: "Ada", age: "adult", color: "#245FE5", garment: "shirt", role: "Teacher", nationality: "Nigerian", marker: "" },
      { id: "B", name: "Tomi", age: "teen", color: "#DCA400", garment: "hoodie", role: "Student", nationality: "", marker: "" },
    ] },
  };
  expect(validateVisualPlan(p, [lines[0]])).toEqual([]);
  const [open, end] = executionSteps(p);
  expect(open.prompt).toContain("single broad cuff stripes");
  expect(open.prompt).not.toContain("Tomi");
  expect(end.prompt).toContain("double parallel cuff stripes");
  const clip = keyframeClips(p)[0];
  expect(clip.prompt).toContain("single broad cuff stripes");
  expect(clip.prompt).toContain("double parallel cuff stripes");
  expect(clip.prompt).toContain("Ada smiles as B walks in.");
  expect(clip.prompt.length).toBeLessThan(4000);
  p.shots[1].cast_ids = ["Z"];
  expect(validateVisualPlan(p, [lines[0]])).toContain("Shot 2 must list each visible saved character ID once, or use an empty cast_ids array.");
});

describe("batched visual planning", () => {
  it("splits 146 beats into 13 sequential batches of at most 12 beats without losing any beat", () => {
    const beats = Array.from({ length: 146 }, (_, i) => `Beat ${i + 1}.`);
    const chunks = splitPlanBeats(beats);
    expect(PLAN_BATCH_BEATS).toBe(12);
    expect(chunks).toHaveLength(13);
    expect(chunks.every((c) => c.length >= 1 && c.length <= 12)).toBe(true);
    expect(chunks.flat()).toEqual(beats);
  });

  it("merges sequential paired batches into one valid renumbered plan even when the next batch stays in the same room", () => {
    const batch1: VisualDirectorPlan = {
      ...plan([
        shot(1, "new_canvas", "Beat one.", "study"),
        shot(2, "edit_previous", "Beat two.", "study"),
        shot(3, "edit_previous", "Beat two.", "study"),
      ]),
      paired_10s: true,
    };
    const ctx = planBatchContext(batch1, 0, 2);
    expect(ctx).toMatchObject({ title: "t", batch_index: 0, batch_count: 2, last_location_id: "study", last_narration_line: "Beat two." });

    const batch2: VisualDirectorPlan = {
      ...plan([
        shot(1, "new_canvas", "Beat three.", "study"),
        shot(2, "edit_previous", "Beat three.", "study"),
      ]),
      paired_10s: true,
    };
    const merged = mergeVisualPlanBatches([batch1, batch2]);
    expect(merged.shots.map((s) => [s.shot_index, s.generation_mode, s.source_shot_index])).toEqual([
      [1, "new_canvas", null],
      [2, "edit_previous", 1],
      [3, "edit_previous", 2],
      [4, "new_canvas", null],
      [5, "edit_previous", 4],
    ]);
    expect(validateVisualPlan(merged, ["Beat one.", "Beat two.", "Beat three."])).toEqual([]);
    expect(keyframeClips(merged).map(({ start, end }) => [start, end])).toEqual([[1, 2], [2, 3], [4, 5]]);
  });

  it("aligns studio-stitch clip capacity with MAX_PLANNED_CLIPS so long batched plans can join", () => {
    expect(MAX_PLANNED_CLIPS).toBe(2000);
    const stitchSource = readFileSync("supabase/functions/studio-stitch/index.ts", "utf8");
    expect(stitchSource).toContain(".max(MAX_PLANNED_CLIPS)");
  });
});

describe("closing keyframe completion", () => {
  it("retries only the skipped closing pictures and merges all endings cleanly without re-inserting earlier ones", async () => {
    const p = { ...plan([
      shot(1, "new_canvas", lines[0], "study"),
      shot(2, "edit_previous", lines[1], "study"),
      shot(3, "new_canvas", lines[2], "street"),
    ]), paired_10s: true as const };
    const targets = terminalSceneShots(p);
    expect(targets).toEqual([2, 3]);
    const asked: number[][] = [];
    const result = await completeEndKeyframes(p, targets, async (_openers, remaining) => {
      asked.push(remaining);
      if (asked.length === 1) {
        return { ok: true, keyframes: [{ after_shot_index: 2, guide: shot(9, "edit_previous", "") }] };
      }
      return { ok: true, keyframes: [{ after_shot_index: 3, guide: shot(10, "edit_previous", "") }] };
    });
    expect(asked).toEqual([[2, 3], [3]]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(validateVisualPlan(result.plan, lines)).toEqual([]);
      expect(keyframeClips(result.plan).map(({ start, end }) => [start, end])).toEqual([[1, 2], [2, 3], [4, 5]]);
    }
  });

  it("does not silently swallow timeouts or rate limits", async () => {
    const p = plan([shot(1, "new_canvas", lines[0], "study")]);
    let calls = 0;
    const result = await completeEndKeyframes(p, [1], async () => {
      calls++;
      return { ok: false, error: "The closing-picture step timed out on this batch.", status: 504, retryable: false };
    });
    expect(calls).toBe(1);
    expect(result).toEqual({
      ok: false,
      error: "The closing-picture step timed out on this batch.",
      status: 504,
      missing: [1],
    });
  });

  it("reports the exact skipped shot numbers if the planner still omits them after retries", async () => {
    const p = plan([
      shot(1, "new_canvas", lines[0], "study"),
      shot(2, "new_canvas", lines[1], "street"),
    ]);
    let calls = 0;
    const result = await completeEndKeyframes(p, [1, 2], async () => {
      calls++;
      return { ok: true, keyframes: [{ after_shot_index: 1, guide: shot(9, "edit_previous", "") }] };
    });
    expect(calls).toBe(3);
    expect(result.ok).toBe(false);
    if ("error" in result) {
      expect(result.status).toBe(422);
      expect(result.missing).toEqual([2]);
      expect(result.error).toContain("shot 2");
      expect(result.error).toContain("planner omitted shot 2");
    }
  });
});
