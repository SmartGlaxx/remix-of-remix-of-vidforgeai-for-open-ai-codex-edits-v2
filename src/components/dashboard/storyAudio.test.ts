import { expect, it } from "vitest";
import { clipAudioEnabled, needsNarration } from "./storyAudio";

it("keeps narration-only clips silent and adds narration", () => {
  expect(clipAudioEnabled("narration")).toBe(false);
  expect(needsNarration("narration")).toBe(true);
});

it("keeps native LTX audio without adding narration", () => {
  expect(clipAudioEnabled("in_video")).toBe(true);
  expect(needsNarration("in_video")).toBe(false);
});

it("combines native LTX audio and narration in mixed mode", () => {
  expect(clipAudioEnabled("mixed")).toBe(true);
  expect(needsNarration("mixed")).toBe(true);
});
