import { whiteboardFonts } from "./whiteboardStyles.mjs";
import { defaultWhiteboardTextDensity } from "./whiteboardLettering.mjs";

export const whiteboardCameraOptions = {
  static: "Static",
  pan_left: "Pan left",
  pan_right: "Pan right",
  zoom_in: "Zoom in",
  zoom_out: "Zoom out",
} as const;

export type WhiteboardCamera = keyof typeof whiteboardCameraOptions;
export type WhiteboardMotion = { camera: WhiteboardCamera; floatObjects: boolean };

export function whiteboardMotion(value: unknown): WhiteboardMotion {
  const saved = value as Partial<WhiteboardMotion> | null;
  return {
    camera: typeof saved?.camera === "string" && Object.prototype.hasOwnProperty.call(whiteboardCameraOptions, saved.camera) ? saved.camera : "static",
    floatObjects: saved?.floatObjects === true,
  };
}

export function hasWhiteboardMotion(value: WhiteboardMotion) {
  return value.camera !== "static" || value.floatObjects;
}

const clampProgress = (progress: number) => Math.max(0, Math.min(1, progress));

export function withWhiteboardCamera(ctx: CanvasRenderingContext2D, camera: WhiteboardCamera, progress: number, paint: () => void, motionInset = false) {
  if (camera === "static") {
    paint();
    return;
  }
  const { width, height } = ctx.canvas;
  const p = clampProgress(progress), eased = p * p * (3 - 2 * p);
  const pan = camera === "pan_left" || camera === "pan_right";
  const scale = pan ? 1.1 : 1 + .16 * (camera === "zoom_out" ? 1 - eased : eased);
  const travel = pan ? width * (scale - 1) * eased * (camera === "pan_left" ? -1 : 1) : 0;
  const x = pan ? (camera === "pan_left" ? travel : travel - width * (scale - 1)) : width * (1 - scale) / 2;
  ctx.save();
  try {
    if (motionInset) {
      // The adjacent video has a fixed frame. Keep camera movement inside
      // the drawing lane so the hand cannot pass in front of that insert.
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      ctx.beginPath();
      ctx.rect(0, 0, width * .63, height);
      ctx.clip();
    }
    const motionWidth = motionInset ? width * .63 : width;
    ctx.translate(x * motionWidth / width, height * (1 - scale) / 2);
    ctx.scale(scale, scale);
    paint();
  } finally {
    ctx.restore();
  }
}

export function whiteboardFloatOffset(progress: number, distance: number) {
  const p = clampProgress(progress);
  if (p === 1) return 0;
  const landing = .74;
  if (p <= landing) return distance * (1 - p / landing) ** 3;
  const settle = (p - landing) / (1 - landing);
  return -distance * .045 * Math.sin(settle * Math.PI * 2) * (1 - settle) ** 2;
}

export const whiteboardLetteringOptions = {
  none: "No lettering",
  marker: "Marker lettering",
  underline: "Underlined lettering",
  boxed: "Framed lettering",
} as const;

type WhiteboardLettering = keyof typeof whiteboardLetteringOptions;
export type WhiteboardOptions = WhiteboardMotion & {
  showHand: boolean;
  border: boolean;
  lettering: WhiteboardLettering;
  fontFamily: "auto" | "sans" | "marker" | "serif" | "condensed" | "mono";
  textDensity: number;
  motionClip?: { path: string; beat: number };
};

export function whiteboardOptions(value: unknown): WhiteboardOptions {
  const saved = value as Partial<WhiteboardOptions> | null;
  const clip = saved?.motionClip;
  return {
    ...whiteboardMotion(value),
    showHand: saved?.showHand !== false,
    border: saved?.border === true,
    lettering: saved?.lettering && Object.prototype.hasOwnProperty.call(whiteboardLetteringOptions, saved.lettering) ? saved.lettering : "none",
    fontFamily: typeof saved?.fontFamily === "string" && Object.prototype.hasOwnProperty.call(whiteboardFonts,saved.fontFamily) ? saved.fontFamily : "auto",
    textDensity: typeof saved?.textDensity === "number" && Number.isFinite(saved.textDensity)
      ? Math.round(Math.max(.2,Math.min(.4,saved.textDensity))*100)/100 : defaultWhiteboardTextDensity,
    ...(typeof clip?.path === "string" && /^([0-9a-f-]{36})\/whiteboard-motion\/[0-9a-f-]{36}\.mp4$/.test(clip.path)
      && Number.isInteger(clip.beat) && clip.beat >= 1 && clip.beat <= 400 ? { motionClip: clip } : {}),
  };
}

// Defaults introduced after earlier exports keep those exports' draft fingerprints stable.
export function whiteboardFingerprintOptions(value: WhiteboardOptions) {
  const { fontFamily, textDensity, ...legacy } = value;
  return { ...legacy, ...(fontFamily !== "auto" ? {fontFamily} : {}),
    ...(textDensity !== defaultWhiteboardTextDensity ? {textDensity} : {}) };
}
