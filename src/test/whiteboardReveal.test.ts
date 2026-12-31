import { afterEach, expect, it, vi } from "vitest";
import { createBoardRenderer } from "../components/explainer/boardRenderer";
import { planBoard, planBoardLettering } from "../components/explainer/boardTimeline";
import { planWhiteboardSweeps } from "../components/explainer/boardSweeps";
import * as drawingHand from "../components/explainer/drawingHand";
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
      fillRect: vi.fn(), clearRect: vi.fn(), translate: vi.fn(), scale: vi.fn(), rect: vi.fn(),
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

it("commits all source-pixel strokes that finish between captured frames", () => {
  const { layers, output } = canvasFixture();
  const paths = Array.from({ length: 120 }, (_, i): BoardStroke => ({
    points: [], component: 1, color: "#406879", phase: "fill", brushWidth: 3.5,
    path: [{ x: i + 1, y: 10 }, { x: i + 1, y: 12 }],
  }));
  const plan = planBoard(paths, { duration: .4, speechDuration: .2, speechStart: 0, traceOnly: true });
  const board = createBoardRenderer(artwork, plan, 1280, 720, "classic-clipart", false, true);
  board.draw(output.ctx, 1 / 30);
  board.draw(output.ctx, .2);
  const revealMask = layers.find(({ pen }) => pen.stroke.mock.calls.length === paths.length)!;
  expect(revealMask.pen.moveTo.mock.calls).toEqual(paths.map(path => [path.path![0].x, 10]));
  board.draw(output.ctx, .3);
  expect(revealMask.pen.stroke).toHaveBeenCalledTimes(paths.length);
  expect(output.pen.drawImage).not.toHaveBeenCalledWith(artwork, 0, 0, 1280, 720);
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

it("clips the finished source artwork by narration regions without drawing or filling paths", () => {
  const {output,layers} = canvasFixture();
  const timeline = planWhiteboardSweeps({
    line:"First plant. Second plant.",start:0,end:4,duration:4.2,
    cues:[{phrase:"First plant",subject:"Seed",focus:[.25,.5]},{phrase:"Second plant",subject:"Seedling",focus:[.75,.5]}],
    words:[{word:"First",start:1,end:1.2},{word:"plant",start:1.2,end:1.8},
      {word:"Second",start:3,end:3.2},{word:"plant",start:3.2,end:3.8}],
  });
  const board = createBoardRenderer(artwork,timeline,1280,720,"editorial-photo");
  board.draw(output.ctx,.5);
  expect(output.pen.drawImage).not.toHaveBeenCalledWith(artwork,0,0,1280,720);
  output.pen.drawImage.mockClear();
  board.draw(output.ctx,1.4);
  expect(output.pen.drawImage.mock.calls.filter(call=>call[0]===artwork)).toHaveLength(1);
  expect(output.pen.clip).toHaveBeenCalledWith(expect.any(fakePath));
  expect(output.pen.stroke).not.toHaveBeenCalled();
  expect(output.pen.fill).not.toHaveBeenCalled();
  expect(layers.flatMap(({pen})=>[...pen.stroke.mock.calls,...pen.fill.mock.calls])).toHaveLength(0);
  board.draw(output.ctx,4);
  expect(output.pen.drawImage).toHaveBeenLastCalledWith(artwork,0,0,1280,720);
});

it.each(["front","behind"] as const)("reveals only the active line of a %s title, then holds it on a shared board", layer => {
  const {output,layers}=canvasFixture();
  const bitmap=document.createElement("canvas");
  bitmap.width=160;
  bitmap.height=160;
  const lettering={
    heading:{text:"Watch it grow",from:0,to:.5,position:"top-left",layer,variant:0},
    x:80,y:140,angle:0,bitmap,
    lines:Array.from({length:4},(_,index)=>({top:index*40,height:40,centerY:index*40-60,text:"Watch it grow"})),
  };
  const timing=planBoardLettering(0,undefined,0,3,4)!;
  const sweeps=timing.sweeps!;
  const plan=planBoard(strokes,{duration:3,speechDuration:3,traceOnly:true,lettering:timing});
  const board=createBoardRenderer(artwork,plan,1280,720,"classic-clipart",false,true,false,lettering);
  board.draw(output.ctx,sweeps[0].start);
  expect(output.pen.drawImage.mock.calls.some(args=>args[0]===bitmap)).toBe(false);
  const artLayer=layers.find(({operations})=>operations.includes("source-in"))!.pen.canvas;
  const hand=vi.spyOn(drawingHand,"drawHand").mockImplementation(()=>{});
  const pen={model:{} as drawingHand.HandModel,art:document.createElement("canvas")};
  for (const [index,sweep] of sweeps.entries()) {
    output.pen.drawImage.mockClear();
    output.pen.rect.mockClear();
    board.draw(output.ctx,(sweep.start+sweep.end)/2,pen);
    const paints=output.pen.drawImage.mock.calls;
    expect(paints[1][0]).toBe(layer==="behind" ? bitmap : artLayer);
    expect(paints[2][0]).toBe(layer==="behind" ? artLayer : bitmap);
    const rects=output.pen.rect.mock.calls;
    expect(rects).toHaveLength(index === 0 ? 1 : 2);
    if (index > 0) expect(rects[0]).toEqual([0,-80,160,index*40]);
    const [x,y,width,height]=rects.at(-1)!;
    expect([x,y,height]).toEqual([0,-80+index*40,40]);
    expect(width).toBeCloseTo(80);
    const [,penX,penY,,,motion]=hand.mock.calls.at(-1)!;
    expect(penX).toBeCloseTo(160);
    expect(penY).toBe(80+index*40);
    expect(motion?.lift).toBe(0);
  }
  output.pen.rect.mockClear();
  board.draw(output.ctx,(sweeps[1].liftStart+sweeps[1].start)/2,pen);
  expect(output.pen.rect.mock.calls).toEqual([[0,-80,160,40]]);
  const [,returnX,returnY,,,returnMotion]=hand.mock.calls.at(-1)!;
  expect(returnX).toBeCloseTo(160);
  expect(returnY).toBeCloseTo(100);
  expect(returnMotion?.lift).toBeCloseTo(1);
  const continued=planBoard(strokes,{duration:3,speechDuration:3,traceOnly:true,range:{from:.5,to:1},lettering:{initial:true}});
  output.pen.drawImage.mockClear();
  output.pen.rect.mockClear();
  createBoardRenderer(artwork,continued,1280,720,"classic-clipart",false,true,false,lettering).draw(output.ctx,0);
  expect(output.pen.drawImage).toHaveBeenCalledWith(bitmap,0,-80);
  expect(output.pen.rect).not.toHaveBeenCalled();
});
