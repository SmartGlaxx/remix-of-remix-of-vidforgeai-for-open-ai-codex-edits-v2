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

it("finishes strict photo and color strokes through the mask with no untraced final paint", () => {
  const { layers, output } = canvasFixture();
  const fill: BoardStroke = {
    points: [100], component: 1, color: "#ca3b32", phase: "fill", brushWidth: 5.4,
    path: [{ x: 35, y: 25 }, { x: 50, y: 45 }],
  };
  const plan = planBoard([strokes[0], fill, strokes[1]], { duration: 2, speechDuration: 1.5, speechStart: 0, traceOnly: true });
  const board = createBoardRenderer(artwork, plan, 1280, 720, "editorial-photo", false, true);
  board.draw(output.ctx, (plan.marks[1].start + plan.marks[1].end) / 2);
  const active = layers.find(({ operations }) => operations.includes("source-in"))!;
  expect(active.pen.stroke).toHaveBeenCalledOnce();
  expect(active.pen.clip).toHaveBeenCalledOnce();
  expect(active.pen.fill).not.toHaveBeenCalled();
  board.draw(output.ctx, 2);
  expect(layers.every(({ pen }) => !pen.fill.mock.calls.length)).toBe(true);
  expect(output.pen.drawImage).not.toHaveBeenCalledWith(artwork, 0, 0, 1280, 720);
});

it("moves only a compact traced island off-board and keeps the earlier concept in place", () => {
  const { output } = canvasFixture();
  const plan = planBoard(strokes, { duration: 6, speechDuration: 5, speechStart: 0, traceOnly: true, range: { from: .5, to: 1 } });
  createBoardRenderer(artwork, plan, 1280, 720, "classic-clipart", true, true).draw(output.ctx, plan.marks[0].start + .1);
  expect(output.pen.drawImage.mock.calls).toHaveLength(3);
  const [, fixed, flying] = output.pen.drawImage.mock.calls;
  expect(fixed.slice(1)).toEqual([0, 0]);
  expect(flying[2]).toBeLessThan(0);
});

it.each(["front","behind"] as const)("composites the %s title as a partial sweep, then holds it on a shared board", layer => {
  const {output,layers}=canvasFixture();
  const bitmap=document.createElement("canvas");
  bitmap.width=160;
  bitmap.height=40;
  const lettering={
    heading:{text:"Watch it grow",from:0,to:.5,position:"top-left",layer,variant:0},
    x:80,y:140,angle:0,color:"#222",
    lines:[{bitmap,x:0,y:0,path:[{x:0,y:20},{x:160,y:20}]}],
  };
  const timing={initial:false,sweeps:[{liftStart:2,start:2.1,end:2.5}]};
  const plan=planBoard(strokes,{duration:3,speechDuration:3,traceOnly:true,lettering:timing});
  const board=createBoardRenderer(artwork,plan,1280,720,"classic-clipart",false,true,false,lettering);
  board.draw(output.ctx,2.1);
  expect(output.pen.drawImage.mock.calls.some(args=>args[0]===bitmap)).toBe(false);
  output.pen.drawImage.mockClear();
  board.draw(output.ctx,2.3);
  const paints=output.pen.drawImage.mock.calls;
  const artLayer=layers.find(({operations})=>operations.includes("source-in"))!.pen.canvas;
  expect(paints[1][0]).toBe(layer==="behind" ? bitmap : artLayer);
  expect(paints[2][0]).toBe(layer==="behind" ? artLayer : bitmap);
  expect(paints.find(args=>args[0]===bitmap)?.[3]).toBeCloseTo(80);
  const continued=planBoard(strokes,{duration:3,speechDuration:3,traceOnly:true,range:{from:.5,to:1},lettering:{initial:true,sweeps:[]}});
  output.pen.drawImage.mockClear();
  createBoardRenderer(artwork,continued,1280,720,"classic-clipart",false,true,false,lettering).draw(output.ctx,0);
  expect(output.pen.drawImage).toHaveBeenCalledWith(bitmap,0,0,160,40,0,0,160,40);
});
