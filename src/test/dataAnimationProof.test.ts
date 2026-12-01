import {describe,it,expect,vi} from "vitest";
import {drawOperations,type DataOperation} from "../components/explainer/drawChart";
import {dataCueSeconds} from "../components/explainer/dataCue";
import timing from "./fixtures/compoundInterestTiming.json";
import proof from "./fixtures/dataInterest.json";
function paint(history:DataOperation[],ops:DataOperation[],p:number){
  const ctx={save:vi.fn(),restore:vi.fn(),fillRect:vi.fn(),strokeRect:vi.fn(),fillText:vi.fn()};
  drawOperations(ctx as unknown as CanvasRenderingContext2D,history,ops,p,"$");
  return ctx;
}
describe("compound interest composition",()=>{
  const ops=proof.map(beat=>beat.operations as DataOperation[]);
  it("holds the principal across four beats, releases the extra dollar on cue and resolves to $121",()=>{
    expect(proof.map(b=>[b.start,b.end])).toEqual([[0,6],[6,14],[14,24],[24,30]]);
    const labels=(i:number,p:number)=>paint(ops.slice(0,i).flat(),ops[i],p).fillText.mock.calls.map(call=>call[0]);
    expect(labels(0,1)).toEqual(expect.arrayContaining(["$10","$11"]));
    expect(labels(1,1)).toContain("Balance  $110");
    expect(labels(2,0)).not.toContain("On interest $1");
    expect(labels(2,1)).toEqual(expect.arrayContaining(["Principal $100","On interest $1"]));
    expect(labels(3,1)).toEqual(expect.arrayContaining(["$121","Interest on interest"]));
  });
  it("reads a real word timestamp from the saved narration fixture",()=>{
    expect(dataCueSeconds(timing[0].srt,"one hundred dollars")).toBe(3.216);
  });
});
import {dataStructure} from "../../supabase/functions/_shared/dataStructure";
it("directs the budget planner to use categories and deltas",()=>{
  expect(dataStructure("Compare a $3,000 monthly budget between renting and buying")).toContain("paired expenses and signed deltas");
});

import {finishDataScenes} from "../../supabase/functions/_shared/dataStructure";
it("renders the budget response as a category comparison with a computed expense delta",()=>{
  const budget={line:"Compare the monthly housing costs.",chart:{type:"bar" as const,
    unit:"$",series:[{label:"Rent",value:1500},{label:"Buy",value:1800}]},
    dataBeat:{cue_phrase:"Compare",operations:[{kind:"split_growth"}]}};
  expect(finishDataScenes("Compare a $3,000 monthly budget between renting and buying",[budget])).toBe(true);
  expect(budget.chart).toMatchObject({type:"comparison",highlight_metric:"Buy Δ +$300"});
  expect(budget).not.toHaveProperty("dataBeat");
});
