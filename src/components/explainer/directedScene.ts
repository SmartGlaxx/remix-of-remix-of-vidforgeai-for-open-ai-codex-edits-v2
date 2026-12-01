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
