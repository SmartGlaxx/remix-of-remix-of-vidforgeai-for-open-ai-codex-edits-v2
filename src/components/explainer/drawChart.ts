export interface Chart {
  title: string;
  type: "bar" | "line" | "comparison" | "metric_counter";
  series: { label: string; value: number }[];
  highlight_metric?: string;
  unit?: string;
  cue_phrase: string;
}

export function drawChart(ctx: CanvasRenderingContext2D, chart: Chart, progress: number) {
  const {series, unit = ""} = chart;
  const format = (value: number) => {
    const number = value.toLocaleString("en-US", {maximumFractionDigits: 2});
    return ["$", "€", "£"].includes(unit) ? unit + number : number + unit;
  };
  ctx.save();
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
  const low=Math.min(0,...series.map(s=>s.value)), high=Math.max(0,...series.map(s=>s.value));
  const y=(v:number)=>530-(v-low)/(high-low||1)*305;
  const step=1080/series.length;
  ctx.strokeStyle="#234253";
  for(let j=0;j<=5;j++){ctx.beginPath();ctx.moveTo(84,225+j*61);ctx.lineTo(1196,225+j*61);ctx.stroke();}
  const points=series.map((s,i)=>{
    const x=90+step*(i+.5), shown=Math.max(0,Math.min(1,phase*series.length-i));
    const top=y(s.value*shown);
    const fill=ctx.createLinearGradient(0,225,0,530);
    fill.addColorStop(0,"#4de1b8");fill.addColorStop(1,"#167374");
    if(chart.type!=="line"){ctx.fillStyle=fill;ctx.fillRect(x-step*.27,y(0),step*.54,top-y(0));}
    ctx.fillStyle="#dae9ef";ctx.textAlign="center";ctx.font="22px sans-serif";
    ctx.fillText(s.label,x,566,step*.95);
    if(shown===1)ctx.fillText(format(s.value),x,top-15,step*.95);
    return {x,y:top,shown};
  }).filter(point=>point.shown>0);
  ctx.strokeStyle="#82ffd1";ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=3;
  ctx.beginPath();points.forEach((pt,i)=>{
    if(!i){ctx.moveTo(pt.x,pt.y);return;}
    const prev=points[i-1], mid=(prev.x+pt.x)/2;
    ctx.bezierCurveTo(mid,prev.y,mid,pt.y,pt.x,pt.y);
  });ctx.stroke();
  for(const pt of points){ctx.beginPath();ctx.arc(pt.x,pt.y,5,0,2*Math.PI);ctx.fill();}
  ctx.restore();
}
