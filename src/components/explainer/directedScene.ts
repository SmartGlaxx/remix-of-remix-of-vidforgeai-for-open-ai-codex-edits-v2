import type { BeatDirection } from "../../../supabase/functions/_shared/explainerDirection";
import type { BoardStroke } from "./sceneStyles";

export function revealOrder(strokes:BoardStroke[],beat?:BeatDirection) {
  if(!beat)return strokes;
  function distance(stroke:BoardStroke){
    const pixel=stroke.points[0], x=(pixel%384)/384, y=Math.floor(pixel/384)/216;
    if(beat!.treatment==="trace_down")return Math.abs(y-beat!.focus[1]);
    if(beat!.treatment==="trace_outward")return Math.hypot(x-beat!.focus[0],y-beat!.focus[1]);
    return Math.abs(x-beat!.focus[0]);
  }
  return [...strokes].sort((a,b)=>distance(a)-distance(b));
}

export function paintDirected(ctx:CanvasRenderingContext2D,image:HTMLImageElement,beat:BeatDirection,p:number) {
  const {width,height}=ctx.canvas;
  const t=p*p*(3-2*p);
  const [fx,fy]=beat.focus, [dx,dy]=beat.destination;
  let zoom=1, x=fx,y=fy;
  switch(beat.treatment){
    case "inspect": zoom=1+.22*t; break;
    case "reveal": case "distance": zoom=1+.22*(1-t); break;
    case "profile": case "negative_space":
      zoom=1.12; x=fx+(dx-fx)*t; y=fy+(dy-fy)*t; break;
    case "paper_slide": case "paper_lift":{
      const step=Math.floor(t*16)/16;
      zoom=1.14;
      if(beat.treatment==="paper_slide")x=fx+(dx-fx)*step;
      else {y=fy+(dy-fy)*step;zoom+=.06*step;}
      break;
    }
  }
  const scale=Math.max(width/image.width,height/image.height)*zoom;
  const w=image.width*scale,h=image.height*scale;
  const left=(width-w)*x, top=(height-h)*y;
  ctx.drawImage(image,left,top,w,h);
  const sx=left+w*fx,sy=top+h*fy,ex=left+w*dx,ey=top+h*dy;
  ctx.save();ctx.strokeStyle="#52ddbd";ctx.lineWidth=4;
  if(beat.treatment==="connect"){
    ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(sx+(ex-sx)*t,sy+(ey-sy)*t);ctx.stroke();
  }else if(beat.treatment==="locate"){
    ctx.beginPath();ctx.arc(sx,sy,28+16*(1-t),-Math.PI/2,Math.PI*2*t-Math.PI/2);ctx.stroke();
  }else if(beat.treatment==="isolate"){
    ctx.globalAlpha=t;ctx.strokeRect(Math.min(sx,ex),Math.min(sy,ey),Math.abs(ex-sx),Math.abs(ey-sy));
  }
  ctx.restore();
}

function background(ctx:CanvasRenderingContext2D,image:HTMLImageElement|null){
  ctx.fillStyle="#101925";ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
  if(image){ctx.save();ctx.globalAlpha=.28;const s=Math.max(ctx.canvas.width/image.width,ctx.canvas.height/image.height);ctx.drawImage(image,(ctx.canvas.width-image.width*s)/2,(ctx.canvas.height-image.height*s)/2,image.width*s,image.height*s);ctx.restore();}
}

export function drawKinetic(ctx:CanvasRenderingContext2D,image:HTMLImageElement|null,text:string,p:number,treatment="phrase_reveal"){
  background(ctx,image);
  const words=text.trim().split(/\s+/).slice(0,12);
  const count=Math.max(1,Math.ceil(words.length*p));
  ctx.save();ctx.textAlign="center";ctx.textBaseline="middle";
  const font=Math.min(90,Math.max(42,720/Math.max(2,words.length)));ctx.font=`800 ${font}px sans-serif`;
  words.slice(0,count).forEach((word,index)=>{
    const x=treatment==="contrast_words" ? (index%2 ? 920:360) : 640;
    const y=360+(index-(words.length-1)/2)*Math.min(90,font*1.15);
    ctx.fillStyle=index===count-1?"#57ebc6":"#f5f6f8";
    ctx.globalAlpha=Math.min(1,Math.max(.2,p*words.length-index));
    ctx.fillText(word,x,y,Math.min(900,treatment==="contrast_words"?520:1000));
  });ctx.restore();
}

export interface MapVisual {kind:"route"|"timeline";points:{label:string;x:number;y:number}[]}
export function drawMap(ctx:CanvasRenderingContext2D,image:HTMLImageElement|null,map:MapVisual,p:number){
  background(ctx,image);
  const pts=map.points;
  ctx.save();ctx.strokeStyle="#57ebc6";ctx.lineWidth=5;ctx.lineCap="round";
  const location=(point:MapVisual["points"][number])=>({x:80+point.x*1120,y:70+point.y*570});
  const extent=Math.min(pts.length-1,Math.max(0,p*(pts.length-1)));
  for(let i=0;i<Math.ceil(extent);i++){
    const from=location(pts[i]),to=location(pts[i+1]),part=Math.min(1,extent-i);
    ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(from.x+(to.x-from.x)*part,from.y+(to.y-from.y)*part);ctx.stroke();
  }
  ctx.font="600 27px sans-serif";ctx.fillStyle="#fff";
  pts.forEach((point,i)=>{if(i>extent+0.05)return;const {x,y}=location(point);
    ctx.beginPath();ctx.arc(x,y,9,0,2*Math.PI);ctx.fillStyle="#57ebc6";ctx.fill();
    ctx.fillStyle="#fff";ctx.fillText(point.label,x+15,y-16,250);
  });ctx.restore();
}
