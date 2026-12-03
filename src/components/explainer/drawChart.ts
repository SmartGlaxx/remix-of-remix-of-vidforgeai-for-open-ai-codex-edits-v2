export interface Chart {
  title: string;
  type: "bar" | "line" | "comparison" | "metric_counter";
  series: { label: string; value: number }[];
  highlight_metric?: string;
  unit?: string;
  cue_phrase: string;
}

export function drawChart(ctx: CanvasRenderingContext2D, chart: Chart, progress: number, variant=0) {
  const {series, unit = ""} = chart;
  const format = (value: number) => {
    const number = value.toLocaleString("en-US", {maximumFractionDigits: 2});
    return ["$", "€", "£"].includes(unit) ? unit + number : number + unit;
  };
  ctx.save();
  ctx.fillStyle="#08131f";ctx.fillRect(0,0,1280,720);
  const accent=variant ? "hsl("+((160+variant*137.5)%360)+" 80% 64%)" : "#4de1b8";
  if(variant){const scale=.8+.15*((variant*.618)%1);ctx.translate(640*(1-scale),360*(1-scale));ctx.scale(scale,scale);}
  const bg = ctx.createLinearGradient(0,0,1280,720);
  bg.addColorStop(0,"#102b41"); bg.addColorStop(1,"#050d19");
  ctx.fillStyle=bg; ctx.fillRect(0,0,1280,720);
  ctx.fillStyle="#b8cfdc"; ctx.font="28px sans-serif"; ctx.fillText(chart.title,64,65,880);
  const phase=Math.min(1,progress*1.6);
  ctx.fillStyle="white"; ctx.font="bold 62px sans-serif";
  ctx.fillText(format(series[series.length-1].value*(chart.type==="metric_counter"?phase:1)),64,148,800);
  if(chart.highlight_metric){
    ctx.fillStyle="#164c49";ctx.beginPath();ctx.roundRect(895,40,320,54,27);ctx.fill();
    ctx.fillStyle="#74ffd1";ctx.font="bold 24px sans-serif";ctx.fillText(chart.highlight_metric,922,75,266);
  }
  if(chart.type==="metric_counter"){
    ctx.fillStyle=accent;ctx.font="30px sans-serif";ctx.fillText(series.at(-1)!.label,66,216,1080);
    ctx.restore();return;
  }
  if(chart.type==="comparison"){
    const max=Math.max(1,...series.map(s=>Math.abs(s.value)));
    series.forEach((s,i)=>{
      const row=224+i*330/series.length;
      ctx.fillStyle="#e4eff3";ctx.font="24px sans-serif";ctx.fillText(s.label,66,row,220);
      const dx=370*s.value/max*phase;
      ctx.fillStyle=accent;ctx.fillRect(680+Math.min(0,dx),row-16,Math.abs(dx),18);
      ctx.fillStyle="#fff";ctx.fillText(format(s.value),1100,row,140);
    });
    ctx.restore();return;
  }
  const low=Math.min(0,...series.map(s=>s.value)), high=Math.max(0,...series.map(s=>s.value));
  const y=(v:number)=>530-(v-low)/(high-low||1)*305;
  const step=1080/series.length;
  ctx.strokeStyle="#234253";
  for(let j=0;j<=5;j++){ctx.beginPath();ctx.moveTo(84,225+j*61);ctx.lineTo(1196,225+j*61);ctx.stroke();}
  const points=series.map((s,i)=>{
    const x=90+step*(i+.5), shown=Math.max(0,Math.min(1,phase*series.length-i));
    const top=y(s.value*shown);
    const fill=ctx.createLinearGradient(0,225,0,530);
    fill.addColorStop(0,accent);fill.addColorStop(1,"#167374");
    if(chart.type!=="line"){ctx.fillStyle=fill;ctx.fillRect(x-step*.27,y(0),step*.54,top-y(0));}
    ctx.fillStyle="#dae9ef";ctx.textAlign="center";ctx.font="22px sans-serif";
    ctx.fillText(s.label,x,566,step*.95);
    if(shown===1)ctx.fillText(format(s.value),x,top-15,step*.95);
    return {x,y:top,shown};
  }).filter(point=>point.shown>0);
  if(chart.type!=="line"){ctx.restore();return;}
  ctx.strokeStyle=accent;ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=3;
  ctx.beginPath();points.forEach((pt,i)=>{
    if(!i){ctx.moveTo(pt.x,pt.y);return;}
    const prev=points[i-1], mid=(prev.x+pt.x)/2;
    ctx.bezierCurveTo(mid,prev.y,mid,pt.y,pt.x,pt.y);
  });ctx.stroke();
  for(const pt of points){ctx.beginPath();ctx.arc(pt.x,pt.y,5,0,2*Math.PI);ctx.fill();}
  ctx.restore();
}

type Datum = {label:string; value:number};
export type DataOperation =
  | {kind:"comparison"; left:Datum; right:Datum; delta_highlight?:string}
  | ({kind:"anchor_block"; id:string; color?:string} & Datum)
  | ({kind:"attach_block"; id:string; to_id:string; total_label:string} & Datum)
  | {kind:"split_growth"; parent_id:string; primary_growth:Datum; secondary_growth:Datum & {spotlight:boolean}}
  | {kind:"resolution"; total:number; highlighted_callout:string};
export interface DataBeat {
  carry_forward:boolean; cue_phrase:string; operations:DataOperation[];
  purpose:string; before:string; during:string; after:string; pause_seconds:number;
}

export function drawOperations(ctx:CanvasRenderingContext2D, history:DataOperation[], current:DataOperation[], progress:number, unit:string, variant=0) {
  const positions = new Map<string,number>();
  const fmt = (n:number) => ["$","£","€"].includes(unit) ? unit+n : n+unit;
  const hue=(160+variant*137.5)%360;
  ctx.save();
  ctx.fillStyle=variant%2?"#171526":"#0b1928"; ctx.fillRect(0,0,1280,720);
  const label=(value:string,x:number,y:number,size=32)=>{
    ctx.fillStyle="#fff"; ctx.font="bold "+size+"px sans-serif"; ctx.fillText(value,x,y,500);
  };
  function paint(op:DataOperation,t:number) {
    if(op.kind==="comparison"){
      [op.left,op.right].forEach((side,i)=>{label(side.label,80+610*i,82);label(fmt(side.value),80+610*i,155,60)});
      if(op.delta_highlight) label(op.delta_highlight,690,203,26);
    } else if(op.kind==="anchor_block" || op.kind==="attach_block"){
      const x=op.kind==="anchor_block"?80:(positions.get(op.to_id)??80)+425;
      positions.set(op.id,x);
      ctx.fillStyle=variant?`hsl(${hue+(op.kind==="anchor_block"?0:35)} 52% 38%)`:op.kind==="anchor_block"?(op.color||"#21587b"):"#28775e";
      ctx.fillRect(x,310,405*t,98);
      if(t>.5){label(op.label+" "+fmt(op.value),x+12,369);if(op.kind==="attach_block")label(op.total_label,x,292)}
    } else if(op.kind==="split_growth"){
      const parent=positions.get(op.parent_id)??505;
      const anchor=positions.values().next().value??80;
      [op.primary_growth,op.secondary_growth].forEach((part,i)=>{
        const x=i?parent:anchor, y=405+88*t;
        ctx.fillStyle=i&&op.secondary_growth.spotlight?"#ffd16d":variant?`hsl(${hue} 72% 65%)`:"#68bde3";
        ctx.fillRect(x,y,i?32:88,32);
        if(t>.35)label(part.label+" "+fmt(part.value),x,y+72,28);
        if(i&&t>.7){ctx.strokeStyle="#ffd16d";ctx.strokeRect(x-5,y-5,42,42)}
      });
    } else {label(fmt(op.total),930,345,58);label(op.highlighted_callout,930,405,27)}
  }
  history.forEach(op=>paint(op,1));
  current.forEach((op,i)=>{const t=Math.min(1,Math.max(0,progress*current.length-i));if(t>0)paint(op,t*t*(3-2*t))});
  ctx.restore();
}
