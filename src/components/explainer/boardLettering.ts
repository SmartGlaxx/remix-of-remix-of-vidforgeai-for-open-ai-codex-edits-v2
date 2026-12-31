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

/** Balance line breaks at the actual font size, using at most four rows. */
export function wrapBoardLettering(text: string, width: number, measure: (value:string)=>number) {
  const totalWidth = measure(text);
  if (totalWidth <= width) return [text];
  const tokens = (text.match(/\S+\s*/g) ?? []).flatMap(token => measure(token.trimEnd()) > width ? [...token] : [token]);
  const spans = tokens.map((_, start) => {
    const choices: { next:number; text:string; width:number }[] = [];
    let joined = "";
    for (let end = start; end < tokens.length; end++) {
      joined += tokens[end];
      const line = joined.trim();
      if (!line) continue;
      const measured = measure(line);
      if (measured > width) break;
      choices.push({ next:end+1, text:line, width:measured });
    }
    return choices;
  });
  for (let count = 2; count <= 4; count++) {
    const aim = totalWidth / count;
    let suffixes = new Map<number, { lines:string[]; cost:number }>([[tokens.length,{lines:[],cost:0}]]);
    for (let row = 0; row < count; row++) {
      const current = new Map<number, { lines:string[]; cost:number }>();
      for (const [start,choices] of spans.entries()) {
        for (const choice of choices) {
          const suffix = suffixes.get(choice.next);
          if (!suffix) continue;
          const cost = suffix.cost+(choice.width-aim)**2;
          if (cost < (current.get(start)?.cost ?? Infinity)) current.set(start,{lines:[choice.text,...suffix.lines],cost});
        }
      }
      suffixes = current;
    }
    const best = suffixes.get(0);
    if (best) return best.lines;
  }
}

export type BoardLetteringArtwork = {
  heading: BoardHeading; x:number; y:number; angle:number; bitmap:HTMLCanvasElement;
  lines: { top:number; height:number; centerY:number; text:string }[];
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
  const inset = pad+7;
  const layer = letteringCanvas(blockWidth+2*inset,blockHeight+2*inset);
  const leftEdge = inset, rightEdge = inset+blockWidth;
  const top = inset, bottom = inset+blockHeight;
  layer.strokeStyle = styleGuide.color;
  layer.lineJoin = "round";
  layer.lineCap = "round";
  // Decorations share the text bitmap so their pixels appear with each line.
  if (styleGuide.decoration !== "none") {
    layer.save();
    const highlight = styleGuide.decoration === "highlight";
    layer.globalAlpha = highlight ? .20 : .84;
    layer.lineWidth = highlight ? 16 : 2.8;
    const ruleY = highlight ? bottom-rowHeight*.39 : bottom-1;
    layer.beginPath();
    if (styleGuide.decoration === "boxed") {
      layer.moveTo(leftEdge-8,bottom+4);
      layer.lineTo(rightEdge+9,bottom+2);
      layer.lineTo(rightEdge+10,top+1);
      layer.lineTo(leftEdge-10,top-1);
      layer.closePath();
    } else {
      layer.moveTo(leftEdge,ruleY);
      layer.lineTo(rightEdge,ruleY-2);
    }
    layer.stroke();
    layer.restore();
  }
  layer.font = font;
  layer.textBaseline = "middle";
  layer.fillStyle = styleGuide.color;
  const halo = heading.layer==="front" && overlap>.07;
  if (halo) {
    layer.lineWidth = 3;
    layer.strokeStyle = "rgba(255,255,255,.92)";
  }
  for (const [i, text] of rows.entries()) {
    const lineWidth = widths[i];
    const lineX = leftEdge+(zone.align==="right" ? blockWidth-lineWidth : zone.align==="center" ? (blockWidth-lineWidth)/2 : 0);
    const lineY = top+(i+.49)*rowHeight;
    if (halo) layer.strokeText(text,lineX,lineY);
    if (styleGuide.shadow) {
      layer.save();
      layer.shadowColor = "rgba(22,22,25,.16)";
      layer.shadowBlur = 3;
      layer.shadowOffsetY = 2;
    }
    layer.fillText(text,lineX,lineY);
    if (styleGuide.shadow) layer.restore();
  }
  // Divide the whole bitmap into line bands, including the decoration padding.
  const lines = rows.map((text, i) => {
    const bandTop = i === 0 ? 0 : top+i*rowHeight;
    const bandBottom = i === rows.length-1 ? layer.canvas.height : top+(i+1)*rowHeight;
    return {top:bandTop,height:bandBottom-bandTop,centerY:top+(i+.49)*rowHeight-layer.canvas.height/2,text};
  });
  // The pen and crop edge share the bitmap's left-center origin and angle.
  const offset = left-inset;
  return {heading,x:x+offset*Math.cos(styleGuide.angle),y:y+offset*Math.sin(styleGuide.angle),
    angle:styleGuide.angle,bitmap:layer.canvas,lines};
}

export function placeLetteringPoint(art:BoardLetteringArtwork, p:BoardPoint) {
  const c=Math.cos(art.angle), s=Math.sin(art.angle);
  return {x:art.x+p.x*c-p.y*s,y:art.y+p.x*s+p.y*c};
}
