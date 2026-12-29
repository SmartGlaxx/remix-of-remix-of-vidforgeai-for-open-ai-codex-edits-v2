import { boardHeight, boardWidth } from "./boardGeometry";
import { boardStrokes } from "./sceneStyles";
import type { WhiteboardOptions } from "./whiteboardMotion";

export type BoardArtwork = HTMLImageElement | HTMLCanvasElement;
export type BoardHeading = {
  text: string; from: number; to: number;
  position: string; layer: "front" | "behind"; variant: number;
};

export function prepareBoardArtwork(image: HTMLImageElement, style: string | undefined, options: WhiteboardOptions) {
  if (!options.border) return { art: image, strokes: boardStrokes(image, style, true) };
  const art = document.createElement("canvas");
  art.width = 1280;
  art.height = 720;
  const pen = art.getContext("2d");
  if (!pen) throw new Error("Could not prepare whiteboard artwork.");
  const { width, height } = art;
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, width, height);
  const gutter = 36;
  const fit = Math.min((width - 2 * gutter) / image.naturalWidth, (height - 2 * gutter) / image.naturalHeight);
  const w = image.naturalWidth * fit, h = image.naturalHeight * fit;
  pen.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  const strokes = boardStrokes(art, style, true);

  const x = 6, y = 6, right = boardWidth - x, bottom = boardHeight - y;
  const path = [{ x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom }, { x, y }];
  pen.strokeStyle = "#1a1918";
  pen.lineWidth = 3.6;
  pen.strokeRect(x * width / boardWidth, y * height / boardHeight, (right - x) * width / boardWidth, (bottom - y) * height / boardHeight);
  strokes.unshift({ points: [], path, color: "#1a1918", phase: "outline", boardBeat: 0, frame: true });
  return { art, strokes };
}
