import { expect, it } from "vitest";
import { mixedChapter } from "../../supabase/functions/_shared/characterCreative";
import { NARRATION_FPS, narrationFramePlan } from "../../supabase/functions/_shared/narratedCuts";
import type { DirectedEvent } from "../../supabase/functions/_shared/automaticDirection";

const words = (count: number, label: string) => `${label} ${Array.from({ length: count - 1 }, (_, index) => `word${index + 1}`).join(" ")}`;
const shot = (index: number, wordCount: number): DirectedEvent => ({
  duration: 5,
  line: words(wordCount, `Beat${index + 1}`),
  purpose: "Explain the beat",
  visual: "One scene",
  action: "One action",
  transition: "cut",
  direction: {
    scene_id: "room", camera: "Wide", start_pose: "Start", end_pose: "End",
    movements: ["Gesture"], motion_prompt: "Gesture once", start_state: "Start", end_state: "End",
    continuity: "independent", animation_priority: index < 2 ? 3 : 0,
  },
});

it("reproduces the old 18-second export schedule from a 30-second narration", () => {
  const lines = [9, 9, 3, 3, 3, 3].map((count, index) => words(count, `Beat${index + 1}`));
  const timeline = narrationFramePlan(lines, 30);
  expect(timeline).toEqual([216, 216, 72, 72, 72, 72]);
  expect((timeline[0] + timeline[1]) / NARRATION_FPS).toBe(18);
  expect(timeline.reduce((sum, frames) => sum + frames, 0) / NARRATION_FPS).toBe(30);
});

it("uses stills so the same 30-second plan stays within its 10-second animation allowance", () => {
  const shots = [9, 9, 3, 3, 3, 3].map((count, index) => shot(index, count));
  const originalSelection = shots.slice(0, 2).reduce((sum, event) => sum + event.duration, 0);
  expect(originalSelection).toBe(10);

  const result = mixedChapter({ scenes: [], shots }, 30, 20);
  const animated = result.shots.filter(event => !event.direction.still_motion);
  const animatedFrames = animated.reduce((sum, event) => sum + (event.direction.narration_frames ?? 0), 0);
  expect(animatedFrames / NARRATION_FPS).toBe(9);
  expect(animatedFrames).toBeLessThanOrEqual(10 * NARRATION_FPS);
  expect(animated.map(event => event.line)).toEqual([shots[0].line]);
  expect(result.shots.slice(1).every(event => event.direction.still_motion === "push")).toBe(true);
  expect(result.shots.map(event => event.line)).toEqual(shots.map(event => event.line));
  expect(result.shots.reduce((sum, event) => sum + (event.direction.narration_frames ?? 0), 0)).toBe(30 * NARRATION_FPS);
});

it("uses the full 10-second allowance when two narration slots each take five seconds", () => {
  const shots = Array.from({ length: 6 }, (_, index) => shot(index, 5));
  const result = mixedChapter({ scenes: [], shots }, 30, 20);
  const animated = result.shots.filter(event => !event.direction.still_motion);
  expect(animated).toHaveLength(2);
  expect(animated.reduce((sum, event) => sum + (event.direction.narration_frames ?? 0), 0) / NARRATION_FPS).toBe(10);
});
