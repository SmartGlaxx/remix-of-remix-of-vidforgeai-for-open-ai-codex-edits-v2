import { describe, expect, it, vi } from "vitest";
import { extractBoardStrokes, boardWidth, boardHeight, type BoardStroke } from "../components/explainer/boardGeometry";
import { boardCueWindows, measureBoardStroke, penArc, planBoard } from "../components/explainer/boardTimeline";
import { markerFoley } from "../components/explainer/boardRenderer";
import { arrangeScenes, previousPlate } from "../components/explainer/sceneEditing.mjs";
import { alignedWords, type BoardCue } from "../../supabase/functions/_shared/whiteboardCues";
import { requestElevenLabsSpeech } from "../../supabase/functions/generate-speech/elevenlabs";

const plate = () => new Uint8ClampedArray(boardWidth * boardHeight * 4).fill(255);
const rectangle = (pixels: Uint8ClampedArray, x: number, y: number, w: number, h: number, rgb: number[]) => {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) pixels.set(rgb, (j * boardWidth + i) * 4);
};
const cue = (phrase: string, x: number): BoardCue => ({ phrase, subject: phrase, focus: [x, .22] });
const scene = () => {
  const pixels = plate();
  rectangle(pixels, 24, 24, 62, 44, [70, 170, 219]);
  rectangle(pixels, 255, 28, 62, 54, [225, 120, 69]);
  return extractBoardStrokes(pixels);
};
const words = [
  { word: "A", start: .4, end: .53 }, { word: "person", start: .6, end: 1.2 },
  { word: "enters", start: 1.27, end: 2.15 }, { word: "the", start: 2.7, end: 2.8 },
  { word: "wooden", start: 3.23, end: 3.6 }, { word: "desk", start: 3.64, end: 4.6 },
];

describe("whiteboard engine", () => {
  it("traces closed outer and hole contours and interior seams before diagonal color runs", () => {
    const pixels = plate();
    rectangle(pixels, 20, 20, 48, 32, [255, 192, 50]);
    rectangle(pixels, 27, 30, 8, 8, [255, 255, 255]);
    rectangle(pixels, 51, 27, 9, 9, [28, 30, 20]);
    const strokes = extractBoardStrokes(pixels);
    const outlines = strokes.filter(stroke => stroke.phase === "outline");
    const fills = strokes.filter(stroke => stroke.phase === "fill");
    expect(outlines.filter(stroke => stroke.perimeter)).toHaveLength(2);
    for (const contour of outlines.filter(stroke => stroke.perimeter)) {
      expect(contour.path?.[0]).toEqual(contour.path?.at(-1));
    }
    expect(outlines.some(stroke => !stroke.perimeter)).toBe(true);
    expect(strokes.slice(outlines.length)).toEqual(fills);
    expect(fills.flatMap(stroke => stroke.path ?? []).some(({ x, y }) => x > 27 && x < 35 && y > 30 && y < 38)).toBe(false);
    expect(fills.some(stroke => stroke.path!.some((p, i, path) => i && Math.abs(p.x - path[i - 1].x) === 1 && Math.abs(p.y - path[i - 1].y) === 1))).toBe(true);
  });

  it("binds by location and spoken order, preserves real pauses, and ends at the word timestamps", () => {
    const strokes = scene();
    const { marks } = planBoard(strokes, { duration: 6, speechDuration: 5, words,
      cues: [cue("person enters", .78), cue("wooden desk", .15)] });
    const right = marks.filter(mark => mark.stroke.component === strokes.at(-1)?.component);
    const left = marks.filter(mark => mark.stroke.component === strokes[0].component);
    expect(right[0].liftStart).toBe(.6);
    expect(right.at(-1)?.end).toBe(2.15);
    expect(left[0].liftStart).toBe(3.23);
    expect(left.at(-1)?.end).toBe(4.6);
    expect(right.filter(mark => mark.stroke.phase === "outline").at(-1)!.end).toBeLessThanOrEqual(right.find(mark => mark.stroke.phase === "fill")!.start);
  });

  it("starts the hand and strokes at narration onset, even with a late cue, and draws through the statement", () => {
    const offset = 20 / 30;
    const { marks } = planBoard(scene(), {
      duration: 7, speechDuration: 5.8, speechStart: offset, transition: offset, words,
      cues: [cue("wooden desk", .15)],
    });
    expect(marks[0].liftStart).toBe(offset);
    expect(marks[0].start).toBeLessThan(offset + .25);
    expect(marks.at(-1)?.end).toBeCloseTo(offset + 5.8);
    expect(marks.every((mark, i) => !i || mark.liftStart - marks[i - 1].end <= .33)).toBe(true);
  });

  it("keeps word cues relative to narration after the transition", () => {
    const offset = 1.1;
    const { marks } = planBoard(scene(), {
      duration: 6.6, speechDuration: 5, speechStart: offset, transition: offset, words,
      cues: [cue("person enters", .15), cue("wooden desk", .76)],
    });
    const second = marks.find(mark => mark.stroke.component !== marks[0].stroke.component)!;
    expect(second.liftStart).toBeGreaterThan(offset + 2.15);
    expect(second.liftStart).toBeLessThanOrEqual(offset + 3.23);
    expect(marks.at(-1)?.end).toBeCloseTo(offset + 5);
  });

  it("completes the illustration on the last captured frame of an unpadded passage", () => {
    const lastFrame = 59 / 30;
    const { marks } = planBoard(scene(), {
      duration: 2, speechDuration: 2, speechStart: 0, drawingEnd: lastFrame,
      cues: [cue("person enters", .15), cue("wooden desk", .76)], words,
    });
    expect(marks.at(-1)?.end).toBe(lastFrame);
    expect(marks.every(mark => mark.end >= mark.start)).toBe(true);
  });

  it("rescales fitted narration and divides a coarse subtitle cue sequentially", () => {
    const cues = [cue("person enters", .15), cue("wooden desk", .76)];
    expect(boardCueWindows(cues, words, "", .5)).toEqual([{ start: .3, end: 1.075 }, { start: 1.615, end: 2.3 }]);
    const srt = "1\r\n00:00:01,000 --> 00:00:05,000\r\nA person enters at the wooden desk.";
    const { marks } = planBoard(scene(), { duration: 6, speechDuration: 5, srt, cues });
    expect(marks[0].liftStart).toBe(1);
    expect(marks.at(-1)?.end).toBe(5);
    expect(marks.every((mark, i) => !i || mark.liftStart >= marks[i - 1].end)).toBe(true);
  });

  it("keeps complete objects across shared exports and falls back to a timed hold without alignment", () => {
    const strokes = scene();
    const first = planBoard(strokes, { duration: 5, speechDuration: 5, range: { from: 0, to: .5 } });
    const second = planBoard(strokes, { duration: 5, speechDuration: 5, range: { from: .5, to: 1 } });
    expect(first.marks.map(mark => mark.stroke)).toEqual(second.initial.map(mark => mark.stroke));
    expect(second.marks[0].stroke.component).not.toBe(first.marks[0].stroke.component);
    expect(first.exit).toBe(false);
    expect(second.exit).toBe(true);
    expect(second.marks.at(-1)?.end).toBe(4.25);
  });

  it("slows around a corner, lifts on an arc, and makes no marker noise during travel", () => {
    const stroke = (points: [number, number][]): BoardStroke => ({ points: [0], color: "black", path: points.map(([x, y]) => ({ x, y })) });
    const straight = measureBoardStroke(stroke([[0, 0], [20, 0], [40, 0]]));
    const corner = measureBoardStroke(stroke([[0, 0], [20, 0], [20, 20]]));
    expect(corner.cost.at(-1)).toBeGreaterThan(straight.cost.at(-1)!);
    expect(penArc({ x: 1, y: 24 }, { x: 40, y: 24 }, .5).y).toBeLessThan(24);
    let samples = new Float32Array();
    const ctx = { createBuffer: (_: number, size: number) => {
      samples = new Float32Array(size);
      return { getChannelData: () => samples };
    } } as unknown as AudioContext;
    const timeline = planBoard(scene(), { duration: 6, speechDuration: 5, words,
      cues: [cue("person enters", .15), cue("wooden desk", .76)] });
    markerFoley(ctx, timeline);
    expect(samples.some(sample => sample !== 0)).toBe(true);
    expect(samples.slice(2.2 * 12000, 3.2 * 12000).every(sample => sample === 0)).toBe(true);
  });

  it("preserves whiteboard edit choices without changing other formats", () => {
    const beats = [
      { line:"one", image:"first", direction:{location:"A",subject:"A"} },
      { line:"two", image:"second", direction:{location:"B",subject:"B"}, boardTransition:"board_pan" },
      { line:"three", image:"third", direction:{location:"C",subject:"C"}, boardTransition:"board_erase" },
    ];
    arrangeScenes(beats, "whiteboard");
    expect(beats).toMatchObject([{edit:{effect:"cut"}},{edit:{effect:"board_pan"}},{edit:{effect:"board_erase"}}]);
    expect(previousPlate(beats, 1)?.image).toBe("first");
    expect(previousPlate([{...beats[0],boardRange:{from:0,to:.5}}, beats[1]], 1)?.boardRange).toEqual({from:0,to:.5});
    arrangeScenes(beats, "comic");
    expect(beats).toMatchObject([{edit:{effect:"cut"}},{edit:{effect:"cut"}},{edit:{effect:"cut"}}]);
  });

  it("requests timestamps in the same speech call and drops performance tags from alignment", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response());
    vi.stubGlobal("AbortSignal", { timeout: () => new AbortController().signal });
    try {
      await requestElevenLabsSpeech("test", "A pen", "voice", "eleven_v3", false, send, undefined, 44100, true);
    } finally { vi.unstubAllGlobals(); }
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toContain("/voice/with-timestamps?output_format=mp3_44100_128");
    const characters = [..."[calm] A pen"];
    expect(alignedWords({ characters, character_start_times_seconds: characters.map((_, i) => i),
      character_end_times_seconds: characters.map((_, i) => i + 1) }))
      .toEqual([{ word: "A", start: 7, end: 8 }, { word: "pen", start: 9, end: 12 }]);
  });
});
