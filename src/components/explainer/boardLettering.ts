import type { BoardPoint } from "./boardGeometry";
import type { BoardArtwork, BoardHeading } from "./whiteboardArtwork";
import type { WhiteboardOptions } from "./whiteboardMotion";
import { whiteboardLetteringTheme } from "./whiteboardStyles.mjs";

const zones: Record<string, {x:number;y:number;width:number;align:CanvasTextAlign}> = {
  "top-left": {x:0,y:.12,width:.49,align:"left"},
  "top-right": {x:1,y:.15,width:.48,align:"right"},
  "left-margin": {x:0,y:.39,width:.34,align:"left"},
  "right-margin": {x:1,y:.41,width:.35,align:"right"},
  "bottom-left": {x:0,y:.81,width:.50,align:"left"},
  "bottom-right": {x:1,y:.79,width:.48,align:"right"},
  angled: {x:.37,y:.71,width:.44,align:"center"},
  "center-band": {x:.5,y:.45,width:.51,align:"center"},
};

type Decoration = "none" | "underline" | "boxed" | "highlight";
export function boardLetteringStyle(heading: BoardHeading, style: string | undefined, options: WhiteboardOptions) {
  const {font,ink} = whiteboardLetteringTheme(style,options.fontFamily);
  const v = heading.variant;
  const decoration:Decoration = options.lettering === "boxed" || options.lettering === "underline" ? options.lettering
    : (["none","highlight","underline","boxed"] as const)[v % 4];
  return {
    font, color: ink[v % ink.length], size: [44, 50, 39, 46, 41, 48][v % 6],
    weight: ([700, 400, 800, 600] as const)[v % 4],
    slant: v % 3 === 1 ? "italic" : "normal", shadow: v % 2 === 0, decoration,
    angle: heading.position === "angled" ? (v % 2 ? -.1 : .085) : 0,
  };
}

/** Measure full strings at their real font size, balancing breaks within three lines. */
export function wrapBoardLettering(text: string, width: number, measure: (value:string)=>number) {
  if (measure(text) <= width) return [text];
  let tokens: string[] = text.match(/\S+\s*/g) ?? [];
  if (tokens.some(token => measure(token.trimEnd()) > width)) {
    tokens = tokens.flatMap(token => measure(token.trimEnd()) > width ? [...token] : [token]);
  }
  const ranges = tokens.map((_, start) => tokens.map((_, end) => end >= start ? tokens.slice(start,end+1).join("").trim() : ""));
  for (const count of [2, 3]) {
    let best: string[] | undefined, cost = Infinity;
    const aim = measure(text) / count;
    function split(start: number, lines: string[], difference: number) {
      const left = count - lines.length;
      if (!left) {
        if (start === tokens.length && difference < cost) { best = lines; cost = difference; }
        return;
      }
      for (let end = left === 1 ? tokens.length - 1 : start; end <= tokens.length - left; end++) {
        const line = ranges[start]?.[end], length = line ? measure(line) : 0;
        if (length > 0 && length <= width) split(end+1, [...lines,line], difference + (length - aim)**2);
      }
    }
    split(0, [], 0);
    if (best) return best;
  }
}

export type LetteringSweep = { path: BoardPoint[]; bitmap?:HTMLCanvasElement; x?:number; y?:number; highlight?:boolean };
export type BoardLetteringArtwork = {
  heading: BoardHeading; x:number; y:number; angle:number; color:string;
  lines:LetteringSweep[]; decoration?:LetteringSweep;
};

function letteringCanvas(width:number, height:number) {
  const canvas=document.createElement("canvas");
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext("2d",{willReadFrequently:width===48});
  if (!ctx) throw new Error("Could not prepare whiteboard lettering.");
  return ctx;
}

function sumInk(art:BoardArtwork, width:number, height:number) {
  const paper=letteringCanvas(48,27), sampleW=paper.canvas.width, sampleH=paper.canvas.height;
  const image="naturalWidth" in art ? {width:art.naturalWidth,height:art.naturalHeight} : art;
  const fit=Math.min(width/image.width,height/image.height);
  const w=image.width*fit, h=image.height*fit;
  paper.fillStyle="#fff";
  paper.fillRect(0,0,sampleW,sampleH);
  paper.drawImage(art,(width-w)/2*sampleW/width,(height-h)/2*sampleH/height,w*sampleW/width,h*sampleH/height);
  const pixels=paper.getImageData(0,0,sampleW,sampleH).data;
  return (left:number, top:number, boxWidth:number, boxHeight:number) => {
    let ink=0, area=0;
    for (let y=Math.max(0,Math.floor(top/height*sampleH));y<Math.min(sampleH,Math.ceil((top+boxHeight)/height*sampleH));y++) {
      for (let x=Math.max(0,Math.floor(left/width*sampleW));x<Math.min(sampleW,Math.ceil((left+boxWidth)/width*sampleW));x++) {
        const at=(y*sampleW+x)*4;
        const tone=Math.min(pixels[at],pixels[at+1],pixels[at+2]);
        ink+=Math.max(0,245-tone);
        area++;
      }
    }
    return ink/Math.max(1,area)/245;
  };
}

export function prepareBoardLettering(
  art:BoardArtwork, heading:BoardHeading, style:string | undefined, options:WhiteboardOptions, fontStack:string, motionInset?:boolean,
): BoardLetteringArtwork | undefined {
  const width=motionInset ? Math.floor(1280*.63) : 1280, height=720;
  const styleGuide=boardLetteringStyle(heading,style,options);
  const zone=zones[heading.position] ?? zones["top-left"];
  const sidePadding=width*(options.camera==="static" ? .066 : .15);
  const textWidth=Math.floor((width-2*sidePadding)*zone.width);
  const measurement=letteringCanvas(1,1);
  let rows: string[] | undefined, size=styleGuide.size, font="";
  for (; size>=20; size-=2) {
    font=`${styleGuide.slant} ${styleGuide.weight} ${size}px ${fontStack}`;
    measurement.font=font;
    rows=wrapBoardLettering(heading.text,textWidth,text=>measurement.measureText(text).width);
    if (rows) break;
  }
  if (!rows?.length) return;
  const rowHeight=Math.ceil(size*1.25), pad=9;
  const widths=rows.map(text=>Math.ceil(measurement.measureText(text).width));
  const blockWidth=Math.max(...widths), blockHeight=rowHeight*rows.length;
  const x=sidePadding+zone.x*(width-(2*sidePadding));
  const left=zone.align==="left" ? 0 : zone.align==="right" ? -blockWidth : -blockWidth/2;
  const y0=zone.y*height;
  const ink=sumInk(art,width,height);
  const edge=options.camera==="static" ? 58 : 92;
  const candidates=[0,-.045,.045,-.085,.085].map(offset=>Math.max(edge+blockHeight/2,Math.min(height-Math.max(edge,102)-blockHeight/2,y0+offset*height)));
  const y=candidates.reduce((best,current)=>ink(x+left,current-blockHeight/2,blockWidth,blockHeight)<ink(x+left,best-blockHeight/2,blockWidth,blockHeight) ? current : best);
  const overlap=ink(x+left,y-blockHeight/2,blockWidth,blockHeight);
  const top=-blockHeight/2;
  const lines=rows.map((text,i)=>{
    const lineWidth=widths[i];
    const lineX=zone.align==="left" ? 0 : zone.align==="right" ? -lineWidth : -lineWidth/2;
    const lineY=top+i*rowHeight;
    const layer=letteringCanvas(lineWidth+2*pad,rowHeight+pad*2);
    layer.font=font;
    layer.textBaseline="middle";
    layer.fillStyle=styleGuide.color;
    const middleY=pad+rowHeight*.49;
    if (heading.layer==="front" && overlap>.07) {
      layer.lineJoin="round";
      layer.lineWidth=3;
      layer.strokeStyle="rgba(255,255,255,.92)";
      layer.strokeText(text,pad,middleY);
    }
    if (styleGuide.shadow) {
      layer.shadowColor="rgba(22,22,25,.16)";
      layer.shadowBlur=3;
      layer.shadowOffsetY=2;
    }
    layer.fillText(text,pad,middleY);
    return {bitmap:layer.canvas,x:lineX-pad,y:lineY-pad,
      path:[{x:lineX-pad,y:lineY+rowHeight*.63},{x:lineX+lineWidth+pad,y:lineY+rowHeight*.63}]};
  });
  const end=left+blockWidth, bottom=top+blockHeight;
  let decoration: LetteringSweep | undefined;
  switch (styleGuide.decoration) {
    case "underline":
      decoration={path:[{x:left,y:bottom-1},{x:end,y:bottom-3}]}; break;
    case "boxed":
      decoration={path:[{x:left-8,y:bottom+4},{x:end+9,y:bottom+2},{x:end+10,y:top+1},{x:left-10,y:top-1},{x:left-8,y:bottom+4}]}; break;
    case "highlight": {
      const middle=top+(rows.length-.4)*rowHeight;
      decoration={path:[{x:left-3,y:middle},{x:end+3,y:middle-1}],highlight:true}; break;
    }
  }
  return {heading,x,y,angle:styleGuide.angle,color:styleGuide.color,lines,decoration};
}

export function letteringPoint(path:BoardPoint[], progress:number) {
  const lengths=path.slice(1).map((to,i)=>Math.hypot(to.x-path[i].x,to.y-path[i].y));
  let remaining=Math.max(0,Math.min(1,progress))*lengths.reduce((sum,value)=>sum+value,0);
  let segment=0;
  while (segment<lengths.length-1 && remaining>lengths[segment]) remaining-=lengths[segment++];
  const from=path[segment], to=path[segment+1];
  const fraction=lengths[segment] ? remaining/lengths[segment] : 0;
  return {x:from.x+(to.x-from.x)*fraction,y:from.y+(to.y-from.y)*fraction,
    segment,tangent:Math.atan2(to.y-from.y,to.x-from.x)};
}

export function placeLetteringPoint(art:BoardLetteringArtwork, p:BoardPoint) {
  const c=Math.cos(art.angle), s=Math.sin(art.angle);
  return {x:art.x+p.x*c-p.y*s,y:art.y+p.x*s+p.y*c};
}
