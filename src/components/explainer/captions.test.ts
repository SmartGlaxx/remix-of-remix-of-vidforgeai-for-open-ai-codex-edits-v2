import { expect, it, vi } from "vitest";
import { drawCaption, defaultCaptions } from "./captions";

it("highlights the active word and keeps the surrounding caption white", () => {
  const draws: {text:string;color:string}[]=[];
  const ctx={
    save:vi.fn(),restore:vi.fn(),translate:vi.fn(),scale:vi.fn(),
    measureText:(text:string)=>({width:text.length*10}),
    fillStyle:"",
    fillText(text:string){draws.push({text,color:this.fillStyle});},
  };
  drawCaption(ctx as unknown as CanvasRenderingContext2D,"One two three four five six",0.4,
    {...defaultCaptions,enabled:true,burnIn:true,highlight:true,style:"plain"});
  expect(draws).toEqual([{text:"One two three four five",color:"white"},{text:"three",color:"#4de1b8"}]);
});

it("renders legacy captions without highlighting", () => {
  const fillText=vi.fn();
  const ctx={save:vi.fn(),restore:vi.fn(),translate:vi.fn(),scale:vi.fn(),measureText:()=>({width:100}),fillText};
  drawCaption(ctx as unknown as CanvasRenderingContext2D,"Hello world",0.5,{...defaultCaptions,style:"plain"});
  expect(fillText).toHaveBeenCalledTimes(1);
});
