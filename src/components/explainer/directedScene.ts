import type { BeatDirection } from "../../../supabase/functions/_shared/explainerDirection";
import type { BoardStroke } from "./sceneStyles";
export { planBoard } from "./boardTimeline";

export function revealOrder(strokes:BoardStroke[],beat?:BeatDirection) {
  if(!strokes.length)return strokes;
  function distance(stroke:BoardStroke){
    const pixel=stroke.points[0], x=(pixel%384)/384, y=Math.floor(pixel/384)/216;
    if(!beat)return x;
    if(beat.treatment==="trace_down")return Math.abs(y-beat!.focus[1]);
    if(beat!.treatment==="trace_outward")return Math.hypot(x-beat!.focus[0],y-beat!.focus[1]);
    return Math.abs(x-beat!.focus[0]);
  }
  const components = new Map<number, BoardStroke[]>();
  for (const stroke of strokes) {
    const id = stroke.component ?? stroke.points[0];
    const group = components.get(id);
    if (group) group.push(stroke);
    else components.set(id, [stroke]);
  }
  const ordered=[...components.values()].sort((a,b)=>distance(a[0])-distance(b[0]));
  const ink=strokes.reduce((sum,stroke)=>sum+stroke.points.length,0);
  const travelBudget = Math.max(1, .12 * ink);
  let end: number | undefined;
  const moves = ordered.flat().map(stroke => {
    const start = stroke.points[0];
    const distance = end === undefined ? 0 : Math.hypot(start % 384 - end % 384, Math.floor(start / 384) - Math.floor(end / 384));
    end = stroke.points[stroke.points.length - 1];
    return { stroke, distance };
  });
  const totalDistance = moves.reduce((sum, move) => sum + move.distance, 0);
  return moves.map(({stroke, distance}) => distance
    ? {...stroke, travel: travelBudget * distance / totalDistance}
    : stroke);
}

export function paintDirected(ctx:CanvasRenderingContext2D,image:HTMLImageElement|HTMLCanvasElement,beat:BeatDirection,p:number) {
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

export interface TechnicalVisual {
  title:string;
  parts:{id:string;label:string;x:number;y:number;shape:"circle"|"box"|"blade"|"gear"|"pipe"|"vessel"}[];
  links:{from:string;to:string}[];
}

export function drawTechnical(ctx:CanvasRenderingContext2D,image:HTMLImageElement|null,visual:TechnicalVisual,p:number,treatment="assemble"){
  background(ctx,null);
  const parts=visual.parts,lookup=new Map(parts.map(part=>[part.id,part]));
  const visible=p*parts.length;
  ctx.save();ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.font="700 32px sans-serif";ctx.fillStyle="#f5f6f8";ctx.fillText(visual.title,640,70,1100);
  ctx.strokeStyle="#385665";ctx.lineWidth=2;ctx.strokeRect(76,104,1128,512);
  for(const link of visual.links){
    const from=lookup.get(link.from),to=lookup.get(link.to);
    if(!from||!to)continue;
    const a=parts.indexOf(from),b=parts.indexOf(to),step=Math.max(0,Math.min(1,visible-Math.max(a,b)));
    if(!step)continue;
    ctx.strokeStyle="#54dbbc";ctx.lineWidth=4;ctx.beginPath();
    ctx.moveTo(120+from.x*1040,120+from.y*460);
    ctx.lineTo(120+(from.x+(to.x-from.x)*step)*1040,120+(from.y+(to.y-from.y)*step)*460);ctx.stroke();
    if(treatment==="flow" && step===1){
      const t=(p*parts.length)%1;
      ctx.fillStyle="#f1c77c";ctx.beginPath();ctx.arc(120+(from.x+(to.x-from.x)*t)*1040,120+(from.y+(to.y-from.y)*t)*460,8,0,Math.PI*2);ctx.fill();
    }
  }
  for(const [index,part] of parts.entries()){
    if(index>visible)break;
    const x=120+part.x*1040,y=120+part.y*460;
    ctx.globalAlpha=Math.min(1,Math.max(.1,visible-index));
    ctx.fillStyle=treatment==="cutaway"&&index===parts.length-1?"#df9c65":"#1f5c68";
    ctx.strokeStyle="#7de5ce";ctx.lineWidth=3;
    ctx.save();ctx.translate(x,y);
    if(part.shape==="blade"){
      for(let arm=0;arm<3;arm++){ctx.save();ctx.rotate(arm*Math.PI*2/3+p*.35);ctx.beginPath();ctx.moveTo(0,-8);ctx.quadraticCurveTo(26,-62,11,-84);ctx.quadraticCurveTo(-7,-69,0,-8);ctx.fill();ctx.stroke();ctx.restore();}
      ctx.beginPath();ctx.arc(0,0,12,0,Math.PI*2);ctx.fill();ctx.stroke();
    }else if(part.shape==="gear"){
      ctx.beginPath();for(let tooth=0;tooth<24;tooth++){const a=tooth*Math.PI/12,r=tooth%3===0?54:44;if(tooth)ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);else ctx.moveTo(Math.cos(a)*r,Math.sin(a)*r);}ctx.closePath();ctx.fill();ctx.stroke();
      ctx.beginPath();ctx.arc(0,0,17,0,Math.PI*2);ctx.fillStyle="#101925";ctx.fill();ctx.stroke();
    }else{
      ctx.beginPath();
      if(part.shape==="circle")ctx.arc(0,0,48,0,Math.PI*2);
      else if(part.shape==="pipe")ctx.roundRect(-76,-20,152,40,12);
      else if(part.shape==="vessel")ctx.roundRect(-49,-53,98,106,18);
      else ctx.roundRect(-66,-42,132,84,9);
      ctx.fill();ctx.stroke();
      if(part.shape==="vessel"){ctx.beginPath();ctx.moveTo(-37,10);ctx.lineTo(37,10);ctx.stroke();}
    }
    ctx.restore();ctx.fillStyle="#fff";ctx.font="600 24px sans-serif";
    ctx.fillText(part.label,x,y+68,180);
  }
  ctx.restore();
}

export interface DepthVisual {planes:[{kind:"ridge"|"architecture"|"foliage";color:string;height:number;offset:number},{kind:"ridge"|"architecture"|"foliage";color:string;height:number;offset:number}]}
export function drawParallax(ctx:CanvasRenderingContext2D,image:HTMLImageElement|null,visual:DepthVisual,p:number,treatment="push_depth"){
  const {width:w,height:h}=ctx.canvas;
  background(ctx,null);
  if(image){
    const scale=Math.max(w/image.width,h/image.height)*1.12;
    const iw=image.width*scale,ih=image.height*scale;
    const travel=treatment==="lateral_depth"?p-.5:treatment==="reveal_depth"?.5-p:0;
    ctx.drawImage(image,(w-iw)/2+travel*25,(h-ih)/2+(treatment==="push_depth"?-.015*p*h:0),iw,ih);
  }
  visual.planes.forEach((plane,index)=>{
    // The nearer plane travels farther, while both planes stay below the subject.
    const baseline=h*(index===0 ? .7-plane.height*.1 : .84-plane.height*.12), speed=(index+1)*70;
    const dx=(treatment==="reveal_depth"?-1:1)*(p-.5)*speed+plane.offset*40;
    ctx.save();ctx.translate(dx,0);ctx.fillStyle=plane.color;ctx.beginPath();
    ctx.moveTo(-speed, h);ctx.lineTo(-speed,baseline+20);
    if(plane.kind==="ridge"){
      for(let x=-speed;x<w+speed;x+=45){const y=baseline+Math.sin(x*.011+index)*22+Math.cos(x*.025)*9;ctx.lineTo(x,y);}
    }else if(plane.kind==="foliage"){
      for(let x=-speed;x<w+speed;x+=35){ctx.lineTo(x,baseline+8);ctx.lineTo(x+12,baseline-30-(x%4)*11);ctx.lineTo(x+25,baseline+8);}
    }else{
      for(let x=-speed;x<w+speed;x+=90){ctx.lineTo(x,baseline);ctx.lineTo(x,baseline-30-(x%5)*9);ctx.lineTo(x+55,baseline-30-(x%5)*9);ctx.lineTo(x+55,baseline);}
    }
    ctx.lineTo(w+speed,h);ctx.closePath();ctx.fill();ctx.restore();
  });
}
