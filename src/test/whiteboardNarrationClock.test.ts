import { expect, it } from "vitest";
import { planWhiteboardSweeps } from "../components/explainer/boardSweeps";
import { whiteboardDurationError, whiteboardSceneTiming } from "../components/explainer/whiteboardTiming.mjs";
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
