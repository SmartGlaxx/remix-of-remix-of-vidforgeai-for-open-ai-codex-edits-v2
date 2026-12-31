import type { WhiteboardOptions } from "./whiteboardMotion";

export type BoardArtwork = HTMLImageElement | HTMLCanvasElement;
export type BoardHeading = {
  text: string; from: number; to: number;
  position: string; layer: "front" | "behind"; variant: number;
};

export function prepareBoardArtwork(image: HTMLImageElement, options: WhiteboardOptions): BoardArtwork {
  if (!options.border) return image;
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
  pen.strokeStyle = "#1a1918";
  pen.lineWidth = 3.6;
  pen.strokeRect(20, 20, width-40, height-40);
  return art;
}
