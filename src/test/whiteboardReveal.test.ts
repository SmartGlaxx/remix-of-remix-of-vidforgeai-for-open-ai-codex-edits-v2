import { afterEach, expect, it, vi } from "vitest";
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
