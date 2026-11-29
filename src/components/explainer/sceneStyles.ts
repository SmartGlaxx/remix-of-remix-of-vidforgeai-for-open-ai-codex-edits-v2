import type { ExplainerExportFormat } from "@/integrations/supabase/types";
import { formatArt } from "./formatArt.mjs";
import { whiteboardArt } from "./whiteboardArt.mjs";
export type StoryFormat = ExplainerExportFormat;

export const artDirections = {
  ...formatArt,
  illustrated: "Editorial narrative illustration, readable silhouettes, natural light, consistent cast and palette.",
  comic: "Single cinematic inked graphic novel panel, expressive gesture, consistent costume and palette. No lettering or gutters.",
  whiteboard: whiteboardArt,
};

export interface BoardStroke {
  points: number[];
  color: string;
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
  for (const seed of ink) {
    const stroke: number[]=[];
    const color=[0,0,0];
    let point: number|undefined=seed;
    while(point!==undefined) {
      const current:number=point;
      ink.delete(current); stroke.push(current);
      for (let channel=0;channel<3;channel++) color[channel]+=pixels[current*4+channel];
      point=steps.map(d=>current+d).find(n=>Math.abs(n%384-current%384)<=1 && ink.has(n));
    }
    strokes.push({points:stroke,color:`rgb(${color.map(value=>Math.round(value/stroke.length)).join(",")})`});
  }
  return strokes;
}

// The small ink map controls the pen order only. Every visible color comes from the original art.
export function drawBoard(ctx: CanvasRenderingContext2D, image: HTMLImageElement, strokes: BoardStroke[], progress: number) {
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
  let count = Math.ceil(strokes.reduce((n, s) => n + s.points.length, 0) * progress / 0.85);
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
  for (const { points } of strokes) {
    if (count <= 0) break;
    for (let i = 0; i < Math.min(count, points.length); i++) {
      x = left + (points[i] % 384 + 0.5) * w / 384;
      y = top + (Math.floor(points[i] / 384) + 0.5) * h / 216;
      if (i === 0) ctx.moveTo(x - 0.01, y);
      ctx.lineTo(x, y);
    }
    count -= points.length;
  }
  ctx.stroke();
  ctx.save(); ctx.translate(x,y); ctx.rotate(-.55);
  ctx.fillStyle="#242a37"; ctx.fillRect(0,-3,76,8);
  ctx.fillStyle="#da9b70"; ctx.beginPath();ctx.ellipse(59,12,26,14,.25,0,Math.PI*2);ctx.fill();
  for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(40+i*6,6+i*4,12,4,.35,0,Math.PI*2);ctx.fill();}
  ctx.restore();
}

export function drawComic(ctx:CanvasRenderingContext2D, first:HTMLImageElement, last:HTMLImageElement, p:number, line:string){
  ctx.fillStyle="#131318";ctx.fillRect(0,0,1280,720);
  function panel(image:HTMLImageElement,x:number,w:number,zoom:number){
    ctx.save();ctx.beginPath();ctx.rect(x,12,w,696);ctx.clip();
    const scale=Math.max(w/image.width,696/image.height)*zoom;
    ctx.drawImage(image,x+(w-image.width*scale)/2,12+(696-image.height*scale)/2,image.width*scale,image.height*scale);
    ctx.restore();
  }
  panel(first,12,612,1+p*.05);
  ctx.save();ctx.globalAlpha=Math.min(1,Math.max(0,(p-.22)*5));panel(last,636,632,1.06-p*.05);ctx.restore();
  const words=line.trim().split(/\s+/);
  const chunk=Math.min(Math.ceil(words.length/9)-1,Math.floor(p*Math.ceil(words.length/9)));
  const caption=words.slice(chunk*9,chunk*9+9).join(" ");
  ctx.font="bold 30px sans-serif";const width=Math.min(1176,ctx.measureText(caption).width+48);
  ctx.fillStyle="#fffaf0";ctx.beginPath();ctx.roundRect(46,555,width,76,24);ctx.fill();
  ctx.beginPath();ctx.moveTo(98,555);ctx.lineTo(84,526);ctx.lineTo(142,555);ctx.fill();
  ctx.fillStyle="#151520";ctx.fillText(caption,70,603,width-48);
}
