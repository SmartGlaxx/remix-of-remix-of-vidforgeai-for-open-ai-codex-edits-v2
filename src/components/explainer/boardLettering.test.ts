import { expect, it, vi } from "vitest";
import { boardLetteringStyle, prepareBoardLettering, wrapBoardLettering } from "./boardLettering";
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
    const palette:string[]=whiteboardLetteringTheme(style.id).ink;
    if (!style.monochrome) expect(palette.some(color=>{
      const channels=color.slice(1).match(/.{2}/g)!.map(hex=>parseInt(hex,16));
      return Math.max(...channels)-Math.min(...channels)>=80;
    })).toBe(true);
    for (const color of palette) {
      const rgb=color.slice(1).match(/.{2}/g)!.map(hex=>parseInt(hex,16)/255);
      const linear=rgb.map(channel=>channel<=.04045 ? channel/12.92 : ((channel+.055)/1.055)**2.4);
      const luminance=linear[0]*.2126+linear[1]*.7152+linear[2]*.0722;
      expect(1.05/(luminance+.05)).toBeGreaterThan(4.5);
      if (style.monochrome) expect(new Set(rgb).size).toBe(1);
    }
  }
});

const twentyWords = "Clean water helps small gardens grow during hot weather and gives their roots enough moisture to keep making fresh leaves.";

it("keeps all twenty words and wraps the block into four balanced lines",()=>{
  const heading = planWhiteboardHeadings([{typography:{text:twentyWords},label:"Scene 1"}],"test",whiteboardOptions({lettering:"marker"}))[0][0];
  const lines = wrapBoardLettering(heading.text,35,text=>text.length);
  expect(lines).toHaveLength(4);
  expect(lines?.join(" ")).toBe(twentyWords);
});

it.each([["Seed"],["Seed shoot"],["Seed shoot petal"],["Seed shoot petal green"]] as const)(
  "gives each line of %s its own sweep within one second, including decoration", (text)=>{
    const fillText = vi.fn();
    const stroke = vi.fn();
    const fake = vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockImplementation(function(this:HTMLCanvasElement) {
      return {canvas:this,measureText:(line:string)=>({width:line.length*60}),fillText,stroke,
        save:vi.fn(),restore:vi.fn(),fillRect:vi.fn(),drawImage:vi.fn(),
        moveTo:vi.fn(),lineTo:vi.fn(),beginPath:vi.fn(),closePath:vi.fn(),
        getImageData:()=>({data:new Uint8ClampedArray(48*27*4).fill(255)})};
    } as unknown as typeof HTMLCanvasElement.prototype.getContext);
    try {
      const source=document.createElement("canvas");
      const heading:BoardHeading={text,from:0,to:1,position:"left-margin",layer:"front",variant:0};
      for (const decoration of ["marker","boxed","underline"] as const) {
        fillText.mockClear();
        stroke.mockClear();
        const block=prepareBoardLettering(source,heading,"classic-clipart",whiteboardOptions({lettering:decoration}),"sans-serif");
        expect(block?.bitmap).toBeInstanceOf(HTMLCanvasElement);
        const lineCount=text.split(" ").length;
        expect(block?.lines).toHaveLength(lineCount);
        expect(fillText).toHaveBeenCalledTimes(lineCount);
        expect(stroke).toHaveBeenCalledTimes(decoration==="marker" ? 0 : 1);
        const sweeps=planBoardLettering(heading.from,undefined,0,3,lineCount)?.sweeps;
        expect(sweeps).toHaveLength(lineCount);
        expect(sweeps![0].start).toBeCloseTo(1.6,12);
        expect(sweeps!.at(-1)?.end).toBeCloseTo(2.6,12);
        for (const [index,sweep] of sweeps!.entries()) {
          expect(sweep.end).toBeGreaterThan(sweep.start);
          if (index === 0) continue;
          expect(sweep.liftStart).toBeCloseTo(sweeps![index-1].end,12);
          expect(sweep.start-sweep.liftStart).toBeCloseTo(.045,12);
        }
        expect(block!.lines[0].top).toBe(0);
        const last = block!.lines.at(-1)!;
        expect(last.top+last.height).toBe(block!.bitmap.height);
      }
    } finally { fake.mockRestore(); }
  },
);

it("uses the artwork-only segment duration, retaining shared lettering and fitting sub-second scenes",()=>{
  const art:BoardStroke[]=Array.from({length:38},(_,i)=>({points:[i,i+1],color:"#282828"}));
  const timing=whiteboardSceneTiming(3,{},false,false,minimumBoardDrawingSeconds(art));
  const lastFrame=timing.duration-1/30;
  const lettering=planBoardLettering(0,undefined,0,lastFrame,4)!;
  const plan=planBoard(art,{...timing,speechStart:0,speechDuration:3,traceOnly:true,drawingEnd:lastFrame,lettering});
  expect(plan.duration).toBe(timing.duration);
  expect(plan.marks).toHaveLength(art.length);
  expect(plan.marks.at(-1)!.end).toBeLessThanOrEqual(lettering.sweeps![0].liftStart+1e-8);
  expect(lettering.sweeps!.at(-1)!.end-lettering.sweeps![0].start).toBeCloseTo(1,12);
  expect(planBoardLettering(0,undefined,0,.5,1)).toEqual({initial:false,sweeps:[{liftStart:0,start:0,end:.5}]});
  const short=planBoardLettering(0,undefined,0,.5,4)!.sweeps!;
  expect(short).toHaveLength(4);
  expect(short.every(sweep=>sweep.end>sweep.start)).toBe(true);
  expect(short.at(-1)?.end).toBe(.5);
  expect(planBoardLettering(.5,{from:0,to:.5},0,lastFrame,4)).toBeUndefined();
  expect(planBoardLettering(0,{from:.5,to:1},0,lastFrame,4)).toEqual({initial:true});
});
