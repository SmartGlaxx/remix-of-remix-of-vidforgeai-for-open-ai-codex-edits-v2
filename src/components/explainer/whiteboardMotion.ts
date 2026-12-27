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

export function withWhiteboardCamera(ctx: CanvasRenderingContext2D, camera: WhiteboardCamera, progress: number, paint: () => void) {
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
    ctx.translate(x, height * (1 - scale) / 2);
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
