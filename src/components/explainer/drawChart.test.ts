import {expect,it,vi} from "vitest";
import {drawChart} from "./drawChart";
it("renders $110 from the planned value for the spoken cue one hundred and ten",()=>{
  const text=vi.fn();
  const ctx=new Proxy({fillText:text,createLinearGradient:()=>({addColorStop:vi.fn()})},{get:(target,key)=>Reflect.get(target,key)??vi.fn()});
  drawChart(ctx as unknown as CanvasRenderingContext2D,{type:"bar",title:"Year one",unit:"$",cue_phrase:"one hundred and ten",series:[{label:"Year one",value:110}]},1);
  expect(text.mock.calls.map(call=>call[0])).toContain("$110");
});
