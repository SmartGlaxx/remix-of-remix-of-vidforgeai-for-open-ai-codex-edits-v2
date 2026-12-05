import { afterEach, expect, it, vi } from "vitest";
import { boardStrokes, drawBoard } from "./sceneStyles";

afterEach(() => vi.restoreAllMocks());

it("samples bright colored ink, excludes white paper, and records the average stroke color", () => {
  const pixels = new Uint8ClampedArray(384 * 216 * 4).fill(255);
  pixels.set([255, 220, 0, 255], 0);
  pixels.set([255, 200, 20, 255], 4);
  pixels.set([245, 245, 245, 255], 8);
  pixels.set([20, 160, 240, 255], 400 * 4);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(), drawImage: vi.fn(), getImageData: () => ({ data: pixels }),
  } as unknown as CanvasRenderingContext2D);

  expect(boardStrokes(new Image())).toEqual([
    { component:0, points: [0, 1], color: "rgb(255,210,10)" },
    { component:400, points: [400], color: "rgb(20,160,240)" },
  ]);
});
it("holds the original illustration at its native aspect ratio once the hand reveal finishes", () => {
  const drawImage = vi.fn();
  const ctx = { canvas: { width: 1280, height: 720 }, fillRect: vi.fn(), drawImage } as unknown as CanvasRenderingContext2D;
  const image = { naturalWidth: 900, naturalHeight: 900 } as HTMLImageElement;
  drawBoard(ctx, image, [{ points: [0, 1], color: "gray" }], 0.85);
  expect(drawImage).toHaveBeenCalledWith(image, 280, 0, 720, 720);
});

it("finishes disconnected objects one at a time and lifts the nib between them", async () => {
  const {revealOrder} = await import("./directedScene");
  const strokes = [ {points:[30],component:30,color:"red"}, {points:[210],component:210,color:"blue"},
    {points:[32],component:30,color:"red"} ];
  const ordered=revealOrder(strokes);
  expect(ordered.map(s=>s.component)).toEqual([30,30,210]);
  expect(ordered[2].travel).toBeGreaterThan(0);
});
