import {drawHand, type HandModel} from "./drawingHand";
import { formatArt } from "./formatArt.mjs";
import { whiteboardArt } from "./whiteboardArt.mjs";
export type StoryFormat = "illustrated" | "whiteboard" | "comic" | "silhouette" | "papercut" | "motiongraphics" | "data" | "kinetic" | "maps" | "scientific" | "parallax";

export const artDirections = {
  ...formatArt,
  whiteboard: whiteboardArt,
};

export interface BoardStroke {
  points: number[];
  color: string;
  component?: number;
  travel?: number;
}

// Sample the actual ink in the illustration. Blank paper never becomes a visible stroke.
export function boardStrokes(image: HTMLImageElement) {
  const paper = document.createElement("canvas");
  paper.width = 384; paper.height = 216;
  const ctx = paper.getContext("2d", {willReadFrequently:true});
  if (!ctx) throw new Error("Could not sample whiteboard ink.");
  ctx.fillStyle = "white"; ctx.fillRect(0,0,384,216);
  ctx.drawImage(image,0,0,384,216);
  const pixels = ctx.getImageData(0,0,384,216).data;
  const ink = new Set<number>();
  for (let i=0;i<384*216;i++) {
    const k=i*4;
    if (Math.max(255-pixels[k],255-pixels[k+1],255-pixels[k+2])>40) ink.add(i);
  }
  const strokes: BoardStroke[]=[];
  const steps=[1,384,-1,-384,385,383,-385,-383];
  const adjacent=(p:number,n:number)=>Math.abs(n%384-p%384)<=1;
  // Flood-fill first: every contour and fill of one connected object stays together.
  for (const seed of ink) {
    const component=[seed];
    ink.delete(seed);
    for(let i=0;i<component.length;i++){
      const p=component[i];
      for(const d of steps){
        const n=p+d;
        if(adjacent(p,n) && ink.delete(n)) component.push(n);
      }
    }
    const members=new Set(component);
    const outline=new Set<number>(), fill=new Set<number>();
    for(const p of component){
      const edge=steps.slice(0,4).some(d=>!adjacent(p,p+d) || !members.has(p+d));
      (edge ? outline : fill).add(p);
    }
    for(const remaining of [outline,fill]){
      for(const first of remaining){
        const points:number[]=[],rgb=[0,0,0];
        let p:number|undefined=first;
        while(p!==undefined){
          const current:number=p;
          remaining.delete(current);
          points.push(current);
          for(let c=0;c<3;c++) rgb[c]+=pixels[current*4+c];
          p=undefined;
          for(const d of steps){
            if(adjacent(current,current+d) && remaining.has(current+d)){p=current+d;break;}
          }
        }
        strokes.push({component:seed,points,color:`rgb(${rgb.map(v=>Math.round(v/points.length)).join(",")})`});
      }
    }
  }
  return strokes;
}

// The small ink map controls the pen order only. Every visible color comes from the original art.
export function drawBoard(ctx: CanvasRenderingContext2D, image: HTMLImageElement, strokes: BoardStroke[], progress: number, hand?: {model:HandModel;art:HTMLCanvasElement}) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
  const left = (width - w) / 2, top = (height - h) / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (progress >= 0.85 || !strokes.length) {
    ctx.drawImage(image, left, top, w, h);
    return;
  }
  let count = strokes.reduce((n, s) => n + s.points.length + (s.travel ?? 0), 0) * progress / 0.85;
  if (count <= 0) return;
  const ink = ctx.createPattern(image, "no-repeat");
  if (!ink) throw new Error("Could not reveal the whiteboard illustration.");
  ink.setTransform(new DOMMatrix().translate(left, top).scale(scale));
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.hypot(w / 384, h / 216) + 1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  let x = left, y = top;
  for (const { points, travel = 0 } of strokes) {
    if (count <= 0) break;
    if (count <= travel) {
      const t=count/travel, eased=t*t*(3-2*t);
      const nextX=left+(points[0]%384+.5)*w/384;
      const nextY=top+(Math.floor(points[0]/384)+.5)*h/216;
      x+=(nextX-x)*eased;
      y+=(nextY-y)*eased-8*Math.sin(t*Math.PI);
      break;
    }
    count-=travel;
    x = left + (points[0] % 384 + .5) * w / 384;
    y = top + (Math.floor(points[0] / 384) + .5) * h / 216;
    ctx.moveTo(x - .01, y);
    ctx.lineTo(x, y);
    const inkPoints = Math.min(count, points.length - 1);
    for (let i = 1; i <= Math.ceil(inkPoints); i++) {
      const nextX = left + (points[i] % 384 + .5) * w / 384;
      const nextY = top + (Math.floor(points[i] / 384) + .5) * h / 216;
      const fraction = Math.min(1, inkPoints - i + 1);
      x += (nextX - x) * fraction;
      y += (nextY - y) * fraction;
      ctx.lineTo(x, y);
    }
    count -= points.length;
  }
  ctx.stroke();
  if (hand) drawHand(ctx,x,y,hand.model,hand.art);
}

export function drawComic(ctx:CanvasRenderingContext2D, first:HTMLImageElement, last:HTMLImageElement, p:number, line:string,treatment?:string){
  ctx.fillStyle="#131318";ctx.fillRect(0,0,1280,720);
  function panel(image:HTMLImageElement,x:number,w:number,zoom:number){
    ctx.save();ctx.beginPath();ctx.rect(x,12,w,696);ctx.clip();
    const scale=Math.max(w/image.width,696/image.height)*zoom;
    ctx.drawImage(image,x+(w-image.width*scale)/2,12+(696-image.height*scale)/2,image.width*scale,image.height*scale);
    ctx.restore();
  }
  const split=treatment==="reaction"?460:treatment==="discovery"?750:624;
  const reveal=treatment==="reaction"?.5:treatment==="discovery"?.68:.22;
  panel(first,12,split-12,1+p*.05);
  ctx.save();ctx.globalAlpha=Math.min(1,Math.max(0,(p-reveal)*5));panel(last,split+12,1256-split,1.06-p*.05);ctx.restore();
}
