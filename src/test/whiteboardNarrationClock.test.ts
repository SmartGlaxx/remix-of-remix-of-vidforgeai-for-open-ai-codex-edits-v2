import { expect, it } from "vitest";
import { planBoard } from "../components/explainer/boardTimeline";
import type { BoardStroke } from "../components/explainer/boardGeometry";
import { planWhiteboardSweeps } from "../components/explainer/boardSweeps";
import { whiteboardDurationError, whiteboardFps, whiteboardSceneTiming } from "../components/explainer/whiteboardTiming.mjs";
import type { BoardLetteringArtwork } from "../components/explainer/boardLettering";

const title: BoardLetteringArtwork = {
  heading:{text:"Seed Water Roots Leaves",from:0,to:1,position:"top-left",layer:"front",variant:0},
  x:80,y:100,angle:0,bitmap:document.createElement("canvas"),
  lines:["Seed","Water","Roots","Leaves"].map((text,index)=>({text,top:index*40,height:40,centerY:index*40-60})),
};
const words = [
  {word:"Seed",start:1.2,end:1.91},
  {word:"Water",start:3.2,end:3.96},
  {word:"Roots",start:5.2,end:5.98},
  {word:"Leaves",start:7.2,end:8.01},
];
const cues = words.map(({word},i)=>({phrase:word,subject:word,focus:[(i+.5)/4,.5] as [number,number]}));

it("puts four finished-art and lettering sweeps on the words' timestamps inside ten seconds",()=>{
  const timing = whiteboardSceneTiming(10,{},false);
  const timeline = planWhiteboardSweeps({line:title.heading.text,title,words,cues,start:0,end:10,duration:timing.duration});
  expect(timing.duration).toBe(10.2);
  expect(timeline.initial).toEqual([]);
  expect(timeline.marks).toEqual([]);
  expect(timeline.artworkSweeps?.sweeps).toHaveLength(4);
  expect(timeline.lettering?.sweeps).toHaveLength(4);
  words.forEach((word,index)=>{
    const picture = timeline.artworkSweeps!.sweeps[index];
    const text = timeline.lettering!.sweeps![index];
    expect(picture.start).toBeCloseTo(word.start-.12);
    expect(text.start).toBeCloseTo(word.start-.12);
    expect(picture.end).toBeCloseTo(word.end);
    expect(text.end).toBeLessThanOrEqual(word.end);
    expect(text.end-text.start).toBeGreaterThanOrEqual(.6);
    expect(picture.left).toBeCloseTo(index/4);
    expect(picture.right).toBeCloseTo((index+1)/4);
  });
  expect(timeline.artworkSweeps).toMatchObject({lineCount:4,revealSeconds:8.01,alignmentFallback:false,compressed:false});
});

it("compresses four lines and their artwork into short speech without padding for complexity",()=>{
  const duration = .6, {audioOffset,...timing} = whiteboardSceneTiming(duration,{edit:{effect:"board_pan",seconds:1.1}},true);
  const shortWords = words.map(({word},i)=>({word,start:(i+.1)*.15,end:(i+1)*.15}));
  const timeline = planWhiteboardSweeps({line:title.heading.text,title,words:shortWords,cues,
    start:audioOffset,end:audioOffset+duration,duration:timing.duration});
  expect(timing.duration).toBeLessThanOrEqual(1.1);
  expect(timing.duration-duration-audioOffset).toBeLessThan(.5);
  const lettering = timeline.lettering!.sweeps!;
  expect(lettering).toHaveLength(4);
  lettering.forEach((sweep,i)=>{
    expect(sweep.end).toBeGreaterThan(sweep.start);
    if (i) expect(sweep.liftStart).toBeGreaterThanOrEqual(lettering[i-1].end);
  });
  expect(lettering.at(-1)!.end).toBeLessThanOrEqual(audioOffset+duration);
  expect(timeline.artworkSweeps!.revealSeconds).toBeLessThanOrEqual(duration);
  expect(timeline.artworkSweeps!.compressed).toBe(true);
});

it("retains earlier shared artwork and flags timing inferred without word alignment",()=>{
  const range = {from:.5,to:1};
  const timeline = planWhiteboardSweeps({line:"Water feeds roots.",cues:cues.slice(1,3),range,title,start:0,end:2,duration:2.2});
  expect(timeline.lettering).toEqual({initial:true});
  expect(timeline.artworkSweeps).toMatchObject({alignmentFallback:true,from:.5,to:1,lineCount:0});
  expect(timeline.artworkSweeps!.sweeps.every(sweep=>sweep.left>=.5)).toBe(true);
});

it("blocks a 12:53 output, and enforces each margin independently before completion",()=>{
  const totals = {selected_duration_seconds:180,narration_seconds:188,final_duration_seconds:773};
  expect(whiteboardDurationError(totals,8)).toMatch(/selected 180\.00s, narration 188\.00s, final 773\.00s/);
  expect(whiteboardDurationError({...totals,final_duration_seconds:193},8)).toBeUndefined();
  expect(whiteboardDurationError({...totals,final_duration_seconds:195},8)).toBeDefined();
  expect(whiteboardDurationError({...totals,narration_seconds:201,final_duration_seconds:201},8)).toBeDefined();
  expect(whiteboardDurationError({...totals,narration_seconds:null},8)).toContain("narration unavailable");
});


const artworkFixture = (count: number): BoardStroke[] => Array.from({ length: count }, (_, i) => {
  const x = 4 + i % 36 * 9;
  const y = 4 + Math.floor(i / 36) * 4;
  return {
    component: 1, points: [], color: i ? "#2d6a9c" : "#212121",
    phase: i ? "fill" : "outline", brushWidth: i ? 3 : 1.8,
    path: [{ x, y }, { x: x + (i ? 2 : 8), y }],
  };
});

it.each([
  ["sparse, short speech", 3, .65],
  ["sparse, long speech", 3, 20],
  ["typical, short speech", 48, .65],
  ["typical, long speech", 48, 20],
  ["very dense, short speech", 1800, .65],
  ["very dense, long speech", 1800, 20],
] as const)("preserves every mark and the audio clock for %s", (_name, count, speechDuration) => {
  const timing = whiteboardSceneTiming(speechDuration, { edit: { effect: "board_pan", seconds: 1.1 } }, true);
  const drawingEnd = Math.min(timing.duration - 1 / whiteboardFps, timing.audioOffset + speechDuration);
  const strokes = artworkFixture(count);
  const { marks, compressed } = planBoard(strokes, {
    duration: timing.duration, speechDuration, speechStart: timing.audioOffset,
    transition: timing.audioOffset, drawingEnd, traceOnly: true,
  });

  expect(marks.map(mark => mark.stroke)).toEqual(strokes);
  expect(marks.every((mark, i) => mark.end > mark.start && mark.start >= mark.liftStart &&
    mark.liftStart >= (marks[i - 1]?.end ?? timing.audioOffset))).toBe(true);
  expect(marks.at(-1)!.end).toBeLessThanOrEqual(drawingEnd);
  expect(timing.duration - timing.audioOffset - speechDuration).toBeLessThanOrEqual(.2 + 1 / whiteboardFps);
  expect(whiteboardDurationError({
    selected_duration_seconds: 30, narration_seconds: speechDuration, final_duration_seconds: timing.duration,
  }, 1)).toBeUndefined();

  if (count === 3) {
    expect(compressed).toBeUndefined();
    expect(marks.at(-1)!.end - timing.audioOffset).toBeLessThan(.6);
  } else if (count === 1800) {
    expect(compressed).toBe(true);
    expect(marks[0].end - marks[0].start).toBeGreaterThan(marks[1].end - marks[1].start);
    expect(new Set(marks.map(mark => Math.ceil(mark.end * whiteboardFps))).size).toBeLessThan(marks.length);
  }
});

it("keeps a sparse drawing at the same comfortable pace when the narration is longer", () => {
  const strokes = artworkFixture(3);
  const short = planBoard(strokes, { duration: 2, speechStart: 0, speechDuration: 2, traceOnly: true });
  const long = planBoard(strokes, { duration: 20, speechStart: 0, speechDuration: 20, traceOnly: true });
  expect(long.marks).toEqual(short.marks);
});
