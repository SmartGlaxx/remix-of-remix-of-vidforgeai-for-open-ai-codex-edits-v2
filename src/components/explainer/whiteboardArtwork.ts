import { boardHeight, boardWidth, type BoardStroke } from "./boardGeometry";
import { boardStrokes } from "./sceneStyles";
import type { WhiteboardOptions } from "./whiteboardMotion";

export type BoardArtwork = HTMLImageElement | HTMLCanvasElement;
export type BoardHeading = { text: string; from: number; to: number };

export function boardArtworkSize(art: BoardArtwork) {
  return { width: "naturalWidth" in art ? art.naturalWidth : art.width, height: "naturalHeight" in art ? art.naturalHeight : art.height };
}

export function prepareBoardArtwork(image: HTMLImageElement, style: string | undefined, options: WhiteboardOptions, headings: BoardHeading[] = []) {
  const labeled = options.lettering !== "none" && headings.some(({ text }) => text.trim());
  if (!labeled && !options.border) return { art: image, strokes: boardStrokes(image, style, true) };
  const art = document.createElement("canvas");
  art.width = 1280; art.height = 720;
  const pen = art.getContext("2d");
  if (!pen) throw new Error("Could not prepare whiteboard lettering.");
  const { width, height } = art;
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, width, height);
  // Reserve an entire lane for separately traced lettering. Keep source art
  // proportional and move it above the lane, preserving the concept's x order.
  const gutter = options.border ? 36 : 0;
  const available = height - gutter * 2 - (labeled ? 128 : 0);
  const fit = Math.min((width - 2 * gutter) / image.naturalWidth, available / image.naturalHeight);
  const w = image.naturalWidth * fit, h = image.naturalHeight * fit;
  pen.drawImage(image, (width - w) / 2, gutter + (available - h) / 2, w, h);
  const strokes = boardStrokes(art, style, true);
  if (labeled) {
    const letters = document.createElement("canvas");
    letters.width = width; letters.height = height;
    const ink = letters.getContext("2d");
    if (!ink) throw new Error("Could not prepare whiteboard lettering.");
    ink.textAlign = "center";
    ink.textBaseline = "middle";
    ink.fillStyle = "#172e43"; ink.strokeStyle = "#172e43"; ink.lineWidth = 4;
    for (const heading of headings) {
      const { text, from, to } = heading;
      if (!text.trim()) continue;
      ink.clearRect(0, 0, width, height);
      const x = (from + to) * width / 2;
      const span = Math.max(1, (to - from) * width - Math.max(44, gutter * 2));
      const center = height - gutter - 65;
      const maxSize = Math.min(52, span / 4.5);
      ink.font = `italic 700 ${maxSize}px "DejaVu Sans", sans-serif`;
      const maxWidth = span - 20;
      const textWidth = Math.min(maxWidth, ink.measureText(text).width);
      ink.fillText(text, x, center, maxWidth);
      if (options.lettering === "underline") {
        ink.beginPath();
        ink.moveTo(x - textWidth / 2, center + 35);
        ink.quadraticCurveTo(x, center + 42, x + textWidth / 2, center + 32);
        ink.stroke();
      } else if (options.lettering === "boxed") {
        ink.beginPath();
        ink.roundRect(x - textWidth / 2 - 8, center - 34, textWidth + 16, 70, 10);
        ink.stroke();
      }
      // A separate set of regions prevents a caption or its rule being
      // assigned to the neighboring narrated beat by the image's geometry.
      for (const stroke of boardStrokes(letters, style, true)) {
        strokes.push({...stroke, component: (stroke.component ?? stroke.points[0]) + boardWidth * boardHeight, boardBeat: from});
      }
      pen.drawImage(letters, 0, 0);
    }
  }
  if (options.border) {
    const x = 6, y = 6, right = boardWidth - x, bottom = boardHeight - y;
    const path = [{ x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom }, { x, y }];
    pen.strokeStyle = "#1a1918"; pen.lineWidth = 3.6;
    pen.strokeRect(x * width / boardWidth, y * height / boardHeight, (right - x) * width / boardWidth, (bottom - y) * height / boardHeight);
    strokes.unshift({ points: [], path, color: "#1a1918", phase: "outline", boardBeat: 0, frame: true });
  }
  return { art, strokes };
}
