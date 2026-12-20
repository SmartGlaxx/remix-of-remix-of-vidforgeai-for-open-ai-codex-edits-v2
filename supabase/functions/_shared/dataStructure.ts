function categoryComparison(brief:string) {
  return /\b(compare|comparison|versus|vs\.?)\b/i.test(brief) &&
    /budget|rent|buy|expense|categor/i.test(brief);
}

export function dataStructure(brief:string) {
  if (categoryComparison(brief))
    return "Use category comparison charts with paired expenses and signed deltas. Each scene compares exactly two values in the same category, in consistent order. Omit block operations. Identify hypothetical amounts and compare equal total budgets.";
  return "Select categorical comparison charts or cumulative operations according to the question.";
}

type PlannedScene = {
  line:string;
  chart?: { type:"bar"|"comparison"|"line"|"metric_counter"|"donut"; unit?:string;
    series:{label:string; value:number}[]; highlight_metric?:string };
  dataBeat?: {cue_phrase:string};
};

// A category's difference is calculated from the displayed pair so its sign
// and value always agree with the bars, even when the model proposes a badge.
export function finishDataScenes(brief:string, scenes:PlannedScene[]) {
  for(const scene of scenes){
    if(!scene.chart) return false;
    if(categoryComparison(brief)){
      const {series,unit=""}=scene.chart;
      if(series.length!==2)return false;
      const delta=series[1].value-series[0].value;
      const magnitude=Math.abs(delta).toLocaleString("en-US",{maximumFractionDigits:2});
      const amount=["$","€","£"].includes(unit)?unit+magnitude:magnitude+unit;
      scene.chart.type="comparison";
      scene.chart.highlight_metric=series[1].label+" Δ "+(delta<0?"−":delta>0?"+":"")+amount;
      delete scene.dataBeat;
    }else if(scene.dataBeat && !scene.line.includes(scene.dataBeat.cue_phrase))return false;
  }
  return true;
}
