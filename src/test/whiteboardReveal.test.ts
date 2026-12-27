import { afterEach, expect, it, vi } from "vitest";
import { whiteboardFloatOffset, whiteboardMotion, withWhiteboardCamera, type WhiteboardCamera } from "../components/explainer/whiteboardMotion";
import { createBoardRenderer } from "../components/explainer/boardRenderer";
import { planBoard } from "../components/explainer/boardTimeline";
import type { BoardStroke } from "../components/explainer/boardGeometry";
import { whiteboardStyles } from "../components/explainer/whiteboardStyles.mjs";

const artwork = { naturalWidth: 1920, naturalHeight: 1080 } as HTMLImageElement;
const fakePath = class { moveTo() {} lineTo() {} closePath() {} };
const stroke = (x: number, component: number): BoardStroke => ({
  points: [component], color: "#1a1918", component, phase: "outline", perimeter: true,
  path: [{ x, y: 20 }, { x: x + 30, y: 20 }, { x: x + 30, y: 60 }, { x, y: 60 }, { x, y: 20 }],
});
const strokes = [stroke(30, 1), stroke(290, 2)];

function canvasFixture() {
  vi.stubGlobal("Path2D", fakePath);
  const layers: ReturnType<typeof context>[] = [];
  function context() {
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    let filter = "none";
    const palettes: string[] = [];
    const operations: string[] = [];
    const pen = {
      canvas, filter, globalCompositeOperation: "source-over", strokeStyle: "#000000", globalAlpha: 1,
      save: vi.fn(() => { filter = pen.filter; }),
      restore: vi.fn(() => { pen.filter = filter; }),
      drawImage: vi.fn((..._args: unknown[]) => {
        palettes.push(pen.filter);
        operations.push(pen.globalCompositeOperation);
      }),
      createPattern: vi.fn(), stroke: vi.fn(), clip: vi.fn(), fill: vi.fn(),
      fillRect: vi.fn(), clearRect: vi.fn(), translate: vi.fn(), scale: vi.fn(),
      moveTo: vi.fn(), lineTo: vi.fn(), beginPath: vi.fn(),
    };
    return { pen, palettes, operations, ctx: pen as unknown as CanvasRenderingContext2D };
  }
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    const item = context();
    item.pen.canvas = this;
    layers.push(item);
    return item.ctx;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  return { layers, output: context() };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("reveals photo pixels through an opaque mask and draws the full source directly at completion", () => {
  const { layers, output } = canvasFixture();
  const plan = planBoard(strokes, { duration: 4, speechDuration: 4 });
  const board = createBoardRenderer(artwork, plan, 1280, 720, "editorial-photo");
  const first = plan.marks[0];
  board.draw(output.ctx, (first.start + first.end) / 2);

  const painting = layers.find(({ operations }) => operations.includes("source-in"))!;
  expect(painting.pen.drawImage).toHaveBeenCalledWith(artwork, 0, 0, 1280, 720);
  expect(painting.pen.clip).toHaveBeenCalledWith(expect.any(fakePath), "evenodd");
  expect(painting.pen.stroke).toHaveBeenCalledOnce();
  expect(painting.pen.strokeStyle).toBe("#000000");
  expect(layers.every(({ pen }) => pen.globalAlpha === 1 && !pen.createPattern.mock.calls.length)).toBe(true);
  expect(output.pen.stroke).not.toHaveBeenCalled();
  expect(output.pen.drawImage).not.toHaveBeenCalledWith(artwork, 0, 0, 1280, 720);

  board.draw(output.ctx, 4);
  expect(output.pen.drawImage).toHaveBeenLastCalledWith(artwork, 0, 0, 1280, 720);
});

it("keeps a finished shared-board segment clipped to its assigned objects", () => {
  const { output, layers } = canvasFixture();
  const plan = planBoard(strokes, { duration: 4, speechDuration: 4, range: { from: 0, to: .5 } });
  createBoardRenderer(artwork, plan, 1280, 720, "classic-clipart").draw(output.ctx, 4);

  expect(layers.flatMap(({ pen }) => pen.fill.mock.calls)).toEqual([[expect.any(fakePath), "evenodd"]]);
  expect(output.pen.drawImage).not.toHaveBeenCalledWith(artwork, 0, 0, 1280, 720);
});

it.each(whiteboardStyles.map(style => [style.id, style.category === "Black & White"] as const))(
  "%s applies its palette during the reveal and to the final source",
  (id, grayscale) => {
    const { output } = canvasFixture();
    const plan = planBoard(strokes, { duration: 4, speechDuration: 4 });
    const board = createBoardRenderer(artwork, plan, 1280, 720, id);
    board.draw(output.ctx, 1);
    board.draw(output.ctx, 4);
    expect(output.palettes).toHaveLength(4);
    expect([...new Set(output.palettes)]).toEqual([grayscale ? "grayscale(1)" : "none"]);
    expect(output.pen.filter).toBe("none");
    expect(output.pen.drawImage).toHaveBeenLastCalledWith(artwork, 0, 0, 1280, 720);
  },
);

it("renders saved pixel-only classic art through completion without a style field", () => {
  const { output } = canvasFixture();
  const plan = planBoard([{ points: [100, 101, 102], color: "black" }], { duration: 4, speechDuration: 4 });
  createBoardRenderer(artwork, plan, 1280, 720).draw(output.ctx, 4);
  expect(output.pen.drawImage).toHaveBeenLastCalledWith(artwork, 0, 0, 1280, 720);
});

it("moves one traced object from offscreen through a bounce and leaves it in its original spot", () => {
  const { output, layers } = canvasFixture();
  const plan = planBoard(strokes, { duration: 4, speechDuration: 4 });
  const board = createBoardRenderer(artwork, plan, 1280, 720, "classic-clipart", true);
  const first = plan.marks[0];
  const time = (progress: number) => first.start + Math.min(1.15, first.end - first.start) * progress;
  board.draw(output.ctx, first.start);
  expect(output.pen.drawImage.mock.lastCall?.[2]).toBe(-720);
  board.draw(output.ctx, time(.8));
  expect(output.pen.drawImage.mock.lastCall?.[2]).toBeGreaterThan(0);
  board.draw(output.ctx, first.end);
  expect(output.pen.drawImage.mock.lastCall?.[2]).toBe(0);
  expect(layers.some(({ operations, pen }) => operations.includes("source-in") && pen.stroke.mock.calls.length > 0)).toBe(true);
  board.draw(output.ctx, plan.duration);
  expect(output.pen.drawImage).toHaveBeenLastCalledWith(artwork, 0, 0, 1280, 720);
  board.draw(output.ctx, first.start);
  expect(output.pen.drawImage.mock.lastCall?.[2]).toBe(-720);
  expect(whiteboardFloatOffset(1, -720)).toBe(0);
});

it("keeps clean drawings and shared objects stationary when entrances do not apply", () => {
  const { output } = canvasFixture();
  const boardPlan = planBoard(strokes, { duration: 4, speechDuration: 4, range: { from: .5, to: 1 } });
  const [next] = boardPlan.marks;
  // The first object is already on the shared canvas from the preceding beat.
  const board = createBoardRenderer(artwork, boardPlan, 1280, 720);
  board.draw(output.ctx, next.start);
  expect(output.pen.drawImage.mock.calls.every(([, x, y]) => x === 0 && y === 0)).toBe(true);
});

it.each([
  { camera:"pan_left", start:[0, -36], end:[-128,-36], scales:[1.1, 1.1] },
  { camera:"pan_right", start:[-128, -36], end:[0,-36], scales:[1.1, 1.1] },
  { camera:"zoom_in", start:[0,0], end:[-102.4,-57.6], scales:[1,1.16] },
  { camera:"zoom_out", start:[-102.4,-57.6], end:[0,0], scales:[1.16,1] },
] as const)("frames the entire board during $camera", ({camera,start,end,scales}) => {
  const {output} = canvasFixture();
  for (const progress of [0,1]) withWhiteboardCamera(output.ctx,camera,progress,()=>output.ctx.drawImage(artwork,0,0));
  for (const [i,expected] of [start,end].entries()) {
    const [x,y] = output.pen.translate.mock.calls[i] as unknown as [number,number];
    expect(x).toBeCloseTo(expected[0]);
    expect(y).toBeCloseTo(expected[1]);
    expect(output.pen.scale).toHaveBeenNthCalledWith(i+1,scales[i],scales[i]);
  }
  expect(output.pen.restore).toHaveBeenCalledTimes(2);
});

it("defaults legacy or invalid camera settings to a static board", () => {
  const {output} = canvasFixture();
  const motion = whiteboardMotion({camera:"unknown" as WhiteboardCamera,floatObjects:"true"});
  expect(motion).toEqual({camera:"static",floatObjects:false});
  withWhiteboardCamera(output.ctx,motion.camera,.5,()=>output.ctx.drawImage(artwork,0,0));
  expect(output.pen.drawImage).toHaveBeenCalledOnce();
  expect(output.pen.translate).not.toHaveBeenCalled();
});
