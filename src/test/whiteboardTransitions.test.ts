import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { arrangeScenes, previousPlate } from "../components/explainer/sceneEditing.mjs";
import { drawBoardTransition } from "../components/explainer/boardRenderer";
import { whiteboardFps, whiteboardSceneTiming } from "../components/explainer/whiteboardTiming.mjs";
import { pickWhiteboardTransition, whiteboardTransitionIds, whiteboardTransitions } from "../components/explainer/whiteboardTransitions.mjs";

afterEach(() => vi.restoreAllMocks());

it("uses one catalog in the worker, studio and provider schema", () => {
  expect(readFileSync("supabase/functions/_shared/whiteboardTransitions.mjs"))
    .toEqual(readFileSync("src/components/explainer/whiteboardTransitions.mjs"));
  expect(whiteboardTransitionIds).toEqual([
    "cut", "board_erase", "board_pan", "slide_left", "slide_right", "slide_up", "slide_down", "drop_down", "mount_up",
    "push_left", "push_right", "push_up", "push_down", "diagonal_wipe_tl", "diagonal_wipe_tr",
    "curtain_open", "iris_reveal", "paper_peel", "zoom_in_fade", "zoom_out_fade", "soft_dissolve",
  ]);
  for (const id of whiteboardTransitionIds.filter(id => id !== "cut")) {
    const frames = whiteboardTransitions[id].frames;
    expect(Number.isInteger(frames)).toBe(true);
    expect(frames / 30).toBeGreaterThanOrEqual(.35);
    expect(frames / 30).toBeLessThanOrEqual(id === "board_erase" ? .75 : .55);
  }
});

it("uses distinct auto mixes without repeating at consecutive boundaries and honors explicit choices", () => {
  const kinds = ["new_scene", "time_passage", "camera_cut"];
  const seen = new Set<string>();
  let last: string | undefined;
  for (let index = 0; index < 80; index++) {
    const kind = kinds[Math.floor(index / 10) % kinds.length];
    const effect = pickWhiteboardTransition(index, kind, "auto", last);
    expect(effect).not.toBe(last);
    seen.add(effect);
    last = effect;
  }
  expect(seen.size).toBe(16);
  expect(pickWhiteboardTransition(2, "new_scene", "curtain_open", "curtain_open")).toBe("curtain_open");
  expect(pickWhiteboardTransition(3, "same_shot", "board_erase")).toBe("none");
});

it("preserves in-progress timing and skips transitions for cuts and shared boards", () => {
  const original = { image: "x", direction: { location: "A", subject: "A" } };
  const saved = { image: "y", direction: { location: "B", subject: "B" }, edit: { kind: "new_scene", effect: "board_pan", seconds: .65 } };
  const continued = { image: "y", direction: { ...saved.direction, boundary: "same_shot" } };
  const unrelated = { image: "z", direction: { location: "C", subject: "C" }, boardTransition: "slide_left" };
  const scenes = [original, saved, continued, unrelated];
  arrangeScenes(scenes, "whiteboard", "cut");
  expect(scenes).toMatchObject([
    { edit: { effect: "cut" } }, { edit: { effect: "board_pan", seconds: .65 } },
    { edit: { effect: "none" } }, { edit: { effect: "cut" } },
  ]);
  expect(previousPlate(scenes, 1)?.image).toBe("x");
  expect(previousPlate(scenes, 2)).toBeUndefined();
  expect(previousPlate(scenes, 3)).toBeUndefined();
  const fresh = [original, { image: "z", direction: unrelated.direction }];
  arrangeScenes(fresh, "whiteboard", "paper_peel");
  expect(fresh[1]).toMatchObject({ edit: { effect: "paper_peel", seconds: 16 / 30 } });
  expect(previousPlate(fresh, 1)?.image).toBe("x");
});

it.each(whiteboardTransitionIds)("aligns the %s transition to whole 30 fps frames before speech", effect => {
  const frames = whiteboardTransitions[effect].frames;
  const scene = { edit: { effect, seconds: frames / whiteboardFps } };
  const timing = whiteboardSceneTiming(2.011, scene, true);
  expect(timing.audioOffset).toBe(frames / whiteboardFps);
  expect(timing.narrationSeconds).toBe(2.011);
  expect(Math.round(timing.duration * whiteboardFps)).toBe(frames + 73);
  expect(whiteboardSceneTiming(2.011, scene, false).audioOffset).toBe(0);
});

it("paints every transition on an opaque white plate and handles an unknown effect", () => {
  const calls = {
    arc: vi.fn(), beginPath: vi.fn(), clip: vi.fn(), closePath: vi.fn(), drawImage: vi.fn(), fill: vi.fn(),
    fillRect: vi.fn(), lineTo: vi.fn(), moveTo: vi.fn(), rect: vi.fn(), restore: vi.fn(), rotate: vi.fn(),
    roundRect: vi.fn(), save: vi.fn(), scale: vi.fn(), translate: vi.fn(),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function(this: HTMLCanvasElement) {
    return { ...calls, canvas: this, globalAlpha: 1 };
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  const ctx = { ...calls, globalAlpha: 1 } as unknown as CanvasRenderingContext2D;
  const plate = document.createElement("canvas");
  plate.width = 640; plate.height = 360;
  for (const id of [...whiteboardTransitionIds.filter(id => id !== "cut"), "future_effect"]) {
    calls.drawImage.mockClear();
    for (const progress of [0, .15, .48, .86, 1]) drawBoardTransition(ctx, plate, progress, id);
    const white = calls.drawImage.mock.calls[0][0];
    expect(white).not.toBe(plate);
    expect(calls.drawImage.mock.calls[0]).toEqual([white, 0, 0]);
    expect(calls.drawImage.mock.lastCall).toEqual([white, 0, 0]);
    expect(calls.drawImage.mock.calls.some(([source]) => source === plate)).toBe(true);
  }
});

it.each([
  ["slide_left", -1, 0],
  ["slide_right", 1, 0],
  ["slide_up", 0, -1],
  ["slide_down", 0, 1],
] as const)("moves the entire outgoing board at full opacity for %s", (effect, x, y) => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  const plate = document.createElement("canvas");
  plate.width = 640; plate.height = 360;
  const ctx = {
    globalAlpha: 1,
    drawImage: vi.fn(function (this: { globalAlpha: number }, ..._args: [CanvasImageSource, number, number]) {
      expect(this.globalAlpha).toBe(1);
    }),
  };
  const target = ctx as unknown as CanvasRenderingContext2D;
  drawBoardTransition(target, plate, 0, effect);
  drawBoardTransition(target, plate, .5, effect);
  drawBoardTransition(target, plate, 1, effect);

  const surface = ctx.drawImage.mock.calls[0][0];
  expect(surface).not.toBe(plate);
  expect(ctx.drawImage.mock.calls).toEqual([
    [surface, 0, 0], [plate, 0, 0],
    [surface, 0, 0], [plate, x * plate.width * .66, y * plate.height * .66],
    [surface, 0, 0],
  ]);
});
