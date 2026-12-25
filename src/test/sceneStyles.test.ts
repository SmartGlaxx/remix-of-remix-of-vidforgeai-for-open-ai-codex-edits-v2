import { expect, it, vi } from "vitest";
import { boardStrokes } from "../components/explainer/sceneStyles";
import { boardWidth, boardHeight } from "../components/explainer/boardGeometry";

it("knocks an off-white vignette and edge-connected shadow out of the sampling canvas", () => {
  const pixels = new Uint8ClampedArray(boardWidth * boardHeight * 4).fill(255);
  const set = (x: number, y: number, rgb: number[]) => pixels.set(rgb, (y * boardWidth + x) * 4);
  const sample = (x: number, y: number) => Array.from(pixels.slice((y * boardWidth + x) * 4, (y * boardWidth + x) * 4 + 3));

  for (let y = 0; y < boardHeight; y++) for (let x = 0; x < boardWidth; x++) {
    const shade = Math.round(20 * (1 - Math.min(28, x, y, boardWidth - 1 - x, boardHeight - 1 - y) / 28));
    set(x, y, [247 - shade, 245 - shade, 240 - shade]);
  }
  for (let x = 105; x < 260; x++) for (let y = 0; y < 76; y++) set(x, y, [212, 209, 203]);
  for (const [x, color] of [[60, [42, 138, 196]], [272, [229, 120, 52]]] as const) {
    for (let j = 0; j < 20; j++) for (let i = 0; i < 30; i++) {
      set(x + i, 88 + j, j === 0 || j === 19 || i === 0 || i === 29 ? [26, 25, 24] : [...color]);
    }
  }
  const mock = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(), drawImage: vi.fn(), getImageData: () => ({ data: pixels }),
  } as unknown as CanvasRenderingContext2D);
  try {
    const strokes = boardStrokes(new Image());
    expect(sample(0, 0)).toEqual([255, 255, 255]);
    expect(sample(boardWidth - 1, boardHeight - 1)).toEqual([255, 255, 255]);
    expect(sample(180, 40)).toEqual([255, 255, 255]);
    expect(sample(160, 88)).toEqual([255, 255, 255]);
    expect(sample(65, 92)).toEqual([42, 138, 196]);
    const islands = new Set(strokes.map(stroke => stroke.component));
    expect(islands.size).toBe(2);
    for (const component of islands) {
      const passes = strokes.filter(stroke => stroke.component === component);
      expect(passes[0]).toMatchObject({ phase: "outline", perimeter: true, color: "#1a1918" });
      const firstFill = passes.findIndex(stroke => stroke.phase === "fill");
      expect(firstFill).toBeGreaterThan(0);
      expect(passes.slice(firstFill).every(stroke => stroke.phase === "fill")).toBe(true);
    }
  } finally { mock.mockRestore(); }
});

it.each(["hyper-realistic", "charcoal-sketch"])("retains pale and dark foreground islands for %s on pure white", style => {
  const pixels = new Uint8ClampedArray(boardWidth * boardHeight * 4).fill(255);
  const set = (x: number, y: number, rgb: number[]) => pixels.set(rgb, (y * boardWidth + x) * 4);
  for (let y = 22; y < 58; y++) for (let x = 30; x < 68; x++) set(x, y, [35, 36, 37]);
  for (let y = 66; y < 110; y++) for (let x = 100; x < 135; x++) {
    set(x, y, x < 102 || y > 104 ? [207, 210, 212] : [230, 234, 237]);
  }
  const mock = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(), drawImage: vi.fn(), getImageData: () => ({ data: pixels }),
  } as unknown as CanvasRenderingContext2D);
  try {
    const strokes = boardStrokes(new Image(), style);
    expect(new Set(strokes.map(stroke => stroke.component)).size).toBe(2);
    expect(strokes.filter(stroke => stroke.perimeter)).toHaveLength(2);
    expect(pixels.slice((80 * boardWidth + 110) * 4, (80 * boardWidth + 110) * 4 + 3)).toEqual(Uint8ClampedArray.of(230, 234, 237));
    expect(pixels.slice(0, 3)).toEqual(Uint8ClampedArray.of(255, 255, 255));
  } finally { mock.mockRestore(); }
});
