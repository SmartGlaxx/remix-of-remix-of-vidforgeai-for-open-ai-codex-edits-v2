import { expect, it } from "vitest";
import { filmImagePrompt, independentOpeningPrompt, mixedScenePrompt } from "../../supabase/functions/_shared/characterCreative";
import { sceneFramePrompt, type EventDirection, type SceneRecord } from "../../supabase/functions/_shared/automaticDirection";
import { oneFrameReminder } from "../../supabase/functions/_shared/videoFrameComposition";
import type { Shot } from "../../supabase/functions/_shared/filmEngine";

const scene: SceneRecord = {
  id: "room",
  layout: "Office with a desk",
  materials: "Matte surfaces",
  lighting: "Soft daylight",
  cast: [{ id: "comp_01", appearance: "Mira, blue shirt", position: "near desk", facing: "toward camera" }],
  props: [{ id: "comp_02", position: "desk", owner: "", hand: "" }],
  landmarks: [{ id: "comp_03", position: "oak door" }],
};

const direction: EventDirection = {
  scene_id: "room",
  camera: "Wide static",
  start_pose: "Standing at the desk",
  end_pose: "Holding the key",
  start_state: "Mira faces the desk",
  end_state: "Mira holds the key",
  continuity: "independent",
  movements: ["Walk to the desk"],
  motion_prompt: "Walk to the desk",
};

const shot = { visual: "Mira finds the key", action: "She picks up the key", direction } as unknown as Shot;

const prompts = () => [
  filmImagePrompt("Three people in an office", false),
  filmImagePrompt("A presenter at a news desk", true),
  independentOpeningPrompt(scene, shot, "Flat 2D cartoon"),
  mixedScenePrompt(scene, shot, "start", "Flat 2D cartoon"),
  sceneFramePrompt(scene, direction, "start"),
  sceneFramePrompt(scene, direction, "end"),
];

it("keeps every character animation image prompt on one borderless frame", () => {
  for (const prompt of prompts()) {
    expect(prompt).toContain("no grid");
    expect(prompt).toContain(oneFrameReminder);
  }
});

it("describes openings as one continuous room instead of a cast sheet", () => {
  expect(filmImagePrompt("Three people in an office", false))
    .toContain("single continuous location seen from one camera at one instant");
  expect(independentOpeningPrompt(scene, shot))
    .toContain("single camera view of one room at one instant");
});
