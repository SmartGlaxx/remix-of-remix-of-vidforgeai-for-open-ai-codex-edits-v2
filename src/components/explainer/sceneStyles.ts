import { type HandModel } from "./drawingHand";
import { boardWidth, boardHeight, extractBoardStrokes, type BoardStroke } from "./boardGeometry";
import { knockOutBoardBackground } from "./boardBackground";
import { planBoard, type BoardTimeline } from "./boardTimeline";
import type { BoardLetteringArtwork } from "./boardLettering";
import { createBoardRenderer } from "./boardRenderer";
export type { BoardStroke } from "./boardGeometry";
import { formatArt } from "./formatArt.mjs";
import { defaultWhiteboardStyle, getWhiteboardStyle } from "./whiteboardStyles.mjs";
import { whiteboardArt } from "./whiteboardArt.mjs";
export type StoryFormat = "illustrated" | "whiteboard" | "comic" | "silhouette" | "papercut" | "motiongraphics" | "data" | "kinetic" | "maps" | "scientific" | "parallax";

export const artDirections = {
  ...formatArt,
  whiteboard: whiteboardArt,
};

// Sample over white so transparency and canvas margins never turn into ink.
export function boardStrokes(image: HTMLImageElement | HTMLCanvasElement, style?: string, traceOnly = false) {
  const paper = document.createElement("canvas");
  paper.width = boardWidth;
  paper.height = boardHeight;
  const ctx = paper.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Could not sample whiteboard ink.");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, boardWidth, boardHeight);
  ctx.drawImage(image, 0, 0, boardWidth, boardHeight);
  const { data } = ctx.getImageData(0, 0, boardWidth, boardHeight);
  const preserveLightInk = getWhiteboardStyle(style).id !== defaultWhiteboardStyle;
  knockOutBoardBackground(data, boardWidth, boardHeight, traceOnly || preserveLightInk);
  return extractBoardStrokes(data, traceOnly ? 250 : preserveLightInk ? 240 : 216, traceOnly);
}

const boardRenderers = new WeakMap<BoardTimeline, ReturnType<typeof createBoardRenderer>>();

export function drawBoard(
  ctx: CanvasRenderingContext2D, image: HTMLImageElement | HTMLCanvasElement, strokes: BoardStroke[],
  progress: number, hand?: { model: HandModel; art: HTMLCanvasElement },
  frame?: { timeline: BoardTimeline; time: number; whiteboardStyle?: string; floatObjects?: boolean; traceOnly?: boolean; motionInset?: boolean; lettering?:BoardLetteringArtwork },
) {
  const { width, height } = ctx.canvas;
  // Preserve the still-frame cutoff for callers holding older sampled strokes.
  if (!frame && progress >= .85 && strokes.every(stroke => !stroke.path)) {
    const iw = "naturalWidth" in image ? image.naturalWidth : image.width;
    const ih = "naturalHeight" in image ? image.naturalHeight : image.height;
    const scale = Math.min(width / iw, height / ih);
    const w = iw * scale, h = ih * scale;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
    return;
  }
  const timeline = frame?.timeline ?? planBoard(strokes, { duration: 1, speechDuration: 1 });
  let renderer = boardRenderers.get(timeline);
  if (!renderer) {
    renderer = createBoardRenderer(image, timeline, width, height, frame?.whiteboardStyle, frame?.floatObjects, frame?.traceOnly, frame?.motionInset, frame?.lettering);
    if (frame) boardRenderers.set(timeline, renderer);
  }
  renderer.draw(ctx, frame?.time ?? progress, hand);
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
