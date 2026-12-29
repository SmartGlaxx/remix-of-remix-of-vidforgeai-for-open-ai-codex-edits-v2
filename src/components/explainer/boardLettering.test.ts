import { expect, it } from "vitest";
import { boardLetteringStyle, letteringPoint, wrapBoardLettering } from "./boardLettering";
import { boardLetteringPositions, planWhiteboardHeadings } from "./whiteboardLettering.mjs";
import { whiteboardOptions } from "./whiteboardMotion";
import { planBoard, minimumBoardDrawingSeconds, planBoardLettering } from "./boardTimeline";
import { whiteboardSceneTiming } from "./whiteboardTiming.mjs";
import { whiteboardLetteringTheme, whiteboardStyles } from "./whiteboardStyles.mjs";
import type { BoardStroke } from "./boardGeometry";
import type { BoardHeading } from "./whiteboardArtwork";

const labels = [
  "The hidden cost of delay","Rain feeds the garden","Opening","Small steps add up","A new path",
  "Scene 6","Every litre counts","Where the water goes","What comes next","Finished in daylight",
];
const scenes=labels.map(label=>({label}));

it("keeps lettering off until enabled and chooses three out of ten distinct boards by default",()=>{
  expect(planWhiteboardHeadings(scenes,"export-1",whiteboardOptions(null)).flat()).toEqual([]);
  const options=whiteboardOptions({lettering:"marker"});
  const planned=planWhiteboardHeadings(scenes,"export-1",options);
  expect(planned).toEqual(planWhiteboardHeadings(scenes,"export-1",options));
  expect(planned.flat()).toHaveLength(3);
  expect(planned.flat().every(({text})=>text!=="Scene 6"&&text!=="Opening")).toBe(true);
  expect(new Set(Array.from({length:8},(_,i)=>JSON.stringify(planWhiteboardHeadings(scenes,`export-${i}`,options)))).size).toBeGreaterThan(1);
});

it("prefers a strong custom heading, skips explicitly empty headings and preserves shared-page lettering",()=>{
  const custom=scenes.map((scene,index)=>({
    ...scene,
    ...(index<3 ? {boardRange:{source:0,from:index/3,to:(index+1)/3}} : {}),
    ...(index===1 ? {typography:{text:"Extra water is wasted"},boardLetteringLayer:"behind"} :
      index===2 ? {typography:{text:""}} : {}),
  }));
  const planned=planWhiteboardHeadings(custom,"export",whiteboardOptions({lettering:"marker",textDensity:.4}));
  expect(planned[1]).toEqual([{text:"Extra water is wasted",from:1/3,to:2/3,position:expect.any(String),layer:"behind",variant:expect.any(Number)}]);
  expect(planned[0]).toEqual(planned[1]);
  expect(planned[2]).toEqual(planned[1]);
  expect(planned.filter((_,index)=>index===0||index>2).flat()).toHaveLength(3);
});

it("varies placement, layering and ink styles within the selected theme and wraps without squeezing",()=>{
  const options=whiteboardOptions({lettering:"marker",textDensity:.4});
  const headings:BoardHeading[]=planWhiteboardHeadings(scenes,"variety",options).flat();
  const styles=headings.map(heading=>boardLetteringStyle(heading,"watercolor-wash",options));
  expect(headings.every(({position},i)=>boardLetteringPositions.includes(position)&&(!i||headings[i-1].position!==position))).toBe(true);
  expect(new Set(headings.map(heading=>heading.layer))).toEqual(new Set(["front","behind"]));
  for (const field of ["size","color","slant","weight","shadow","decoration"] as const) {
    expect(new Set(styles.map(style=>style[field])).size).toBeGreaterThan(1);
  }
  expect(styles.every(style=>whiteboardLetteringTheme("watercolor-wash").ink.includes(style.color))).toBe(true);
  const measure=(text:string)=>text.length;
  expect(wrapBoardLettering("Clean water",20,measure)).toEqual(["Clean water"]);
  expect(wrapBoardLettering("Clean water for gardens",13,measure)).toEqual(["Clean water","for gardens"]);
  expect(wrapBoardLettering("Green gardens use clean water",13,measure)).toEqual(["Green","gardens use","clean water"]);
});

it("uses an installed-style-family match and a user override, and keeps every ink readable on white",()=>{
  expect(whiteboardLetteringTheme("editorial-photo").font).toBe("serif");
  expect(whiteboardLetteringTheme("marker-sketch").font).toBe("marker");
  expect(whiteboardLetteringTheme("architectural-draft").font).toBe("mono");
  expect(whiteboardLetteringTheme("editorial-photo",whiteboardOptions({fontFamily:"condensed"}).fontFamily).font).toBe("condensed");
  for (const style of whiteboardStyles) {
    for (const color of whiteboardLetteringTheme(style.id).ink) {
      const rgb=color.slice(1).match(/.{2}/g)!.map(hex=>parseInt(hex,16)/255);
      const linear=rgb.map(channel=>channel<=.04045 ? channel/12.92 : ((channel+.055)/1.055)**2.4);
      const luminance=linear[0]*.2126+linear[1]*.7152+linear[2]*.0722;
      expect(1.05/(luminance+.05)).toBeGreaterThan(4.5);
      if (style.monochrome) expect(new Set(rgb).size).toBe(1);
    }
  }
});

it("fits three straight lettering sweeps plus a box within the artwork-only segment duration",()=>{
  const art:BoardStroke[]=Array.from({length:38},(_,i)=>({points:[i,i+1],color:"#282828"}));
  const minimum=minimumBoardDrawingSeconds(art);
  const timing=whiteboardSceneTiming(3,{},false,false,minimum);
  const lastFrame=timing.duration-1/30;
  const lettering=planBoardLettering(0,undefined,3,true,0,lastFrame)!;
  const plan=planBoard(art,{...timing,speechStart:0,speechDuration:3,traceOnly:true,drawingEnd:lastFrame,lettering});
  expect(plan.duration).toBe(timing.duration);
  expect(plan.marks).toHaveLength(art.length);
  expect(plan.marks.at(-1)!.end).toBeLessThanOrEqual(lettering.sweeps[0].liftStart+1e-8);
  expect(lettering.sweeps.at(-1)!.end-lettering.sweeps[0].liftStart).toBeLessThan(1.21);
  for (const line of lettering.sweeps.slice(0,3)) {
    expect(line.end-line.start).toBeGreaterThanOrEqual(.25);
    expect(line.end-line.start).toBeLessThan(.45);
  }
  expect(letteringPoint([{x:20,y:18},{x:100,y:18}],.4)).toMatchObject({x:52,y:18,tangent:0});
  expect(planBoardLettering(.5,{from:0,to:.5},3,false,0,lastFrame)).toBeUndefined();
  expect(planBoardLettering(0,{from:.5,to:1},3,false,0,lastFrame)).toEqual({initial:true,sweeps:[]});
});
