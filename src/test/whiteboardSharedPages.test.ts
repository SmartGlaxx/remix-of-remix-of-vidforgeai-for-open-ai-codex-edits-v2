import { expect, it } from "vitest";
import { arrangeScenes, boardDescription } from "../components/explainer/sceneEditing.mjs";
import { planWhiteboardHeadings } from "../components/explainer/whiteboardLettering.mjs";
import { planBoard } from "../components/explainer/boardTimeline";
import type { BoardStroke } from "../components/explainer/boardGeometry";
import { whiteboardOptions, whiteboardFloatOffset } from "../components/explainer/whiteboardMotion";
import { whiteboardSceneTiming } from "../components/explainer/whiteboardTiming.mjs";

const stroke = (component: number, x: number, boardBeat?: number): BoardStroke => ({
  component, points: [0], color: "#172e43", path: [{ x, y: 22 }, { x: x + 4, y: 30 }], boardBeat,
});

it("keeps related different subjects and lettering on one narrated page until a new board", () => {
  const scenes = ["seed", "water", "sprout", "roots"].map((subject, i) => ({
    label: subject, prompt: "isolated " + subject, typography: { text: subject.toUpperCase() },
    direction: { location: "growth", subject, boundary: i ? "same_shot" : "new_scene" },
  }));
  arrangeScenes(scenes, "whiteboard", "slide_down", true);
  expect(scenes).toMatchObject([
    { boardRange: { source: 0, from: 0, to: 1/3 } },
    { boardRange: { source: 0, from: 1/3, to: 2/3 }, edit: { effect: "none" } },
    { boardRange: { source: 0, from: 2/3, to: 1 }, edit: { effect: "none" } },
    { edit: { effect: "slide_down" } },
  ]);
  expect(boardDescription(scenes,0,true)).toContain("isolated sprout");
  expect(boardDescription(scenes,0,true)).not.toContain("isolated roots");
  const headings=planWhiteboardHeadings(scenes,"shared-board",whiteboardOptions({lettering:"marker"}));
  expect(headings[1]).toEqual(headings[0]);
  expect(headings[2]).toEqual(headings[0]);
  expect(new Set(headings.flat().map(heading=>heading.text)).size).toBe(1);
});

it("respects a manual same-board choice and a manual fresh-board choice", () => {
  const scenes = [
    { prompt: "first", direction: { subject:"cup",location:"kitchen" } },
    { prompt:"second", boardContinue:true, direction:{subject:"sky",location:"outdoors",boundary:"new_scene"} },
    { prompt:"third", boardContinue:false, direction:{subject:"sky",location:"outdoors",boundary:"same_shot"} },
  ];
  arrangeScenes(scenes,"whiteboard","slide_left",true);
  expect(scenes).toMatchObject([
    { boardRange: { source:0, from:0, to:.5 } },
    { boardRange: { source:0, from:.5, to:1 }, edit:{effect:"none"} },
    { edit:{kind:"new_scene",effect:"slide_left"} },
  ]);
});

it("keeps legacy partition ordering and uses only narration plus a short transition for new exports", () => {
  const strokes = [stroke(1,22),stroke(2,75),stroke(3,105),stroke(4,210),stroke(5,26,.5)];
  const range = { from:.5, to:1 };
  const plan = planBoard(strokes,{duration:2,speechDuration:1,speechStart:0,range,traceOnly:true});
  expect(plan.initial.map(mark=>mark.stroke.component)).toEqual([1,2,3]);
  expect(plan.marks.map(mark=>mark.stroke.component)).toEqual([5,4]);

  const timing = whiteboardSceneTiming(1,{edit:{effect:"slide_up",seconds:13/30}},true);
  expect(timing.narrationSeconds).toBe(1);
  expect(timing.audioOffset).toBe(7/30);
  expect(timing.duration).toBeLessThanOrEqual(1.5);
});

it("normalizes malformed saved options and returns floating artwork to its anchor", () => {
  expect(whiteboardOptions({camera:"bad",showHand:false,lettering:"boxed",motionClip:{path:"https://x.test/video.mp4",beat:1}}))
    .toEqual({camera:"static",showHand:false,lettering:"boxed",border:false,floatObjects:false,fontFamily:"auto",textDensity:.3});
  expect(whiteboardFloatOffset(0,-720)).toBe(-720);
  expect(whiteboardFloatOffset(.8,-720)).toBeGreaterThan(0);
  expect(whiteboardFloatOffset(1,-720)).toBe(0);
});
