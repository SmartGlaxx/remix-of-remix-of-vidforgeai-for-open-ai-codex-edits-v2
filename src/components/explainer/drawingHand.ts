import female1 from "./assets/whiteboard-hand-female-1.webp";
import female2 from "./assets/whiteboard-hand-female-2.webp";
import female3 from "./assets/whiteboard-hand-female-3.webp";
import female4 from "./assets/whiteboard-hand-female-4.webp";
import female5 from "./assets/whiteboard-hand-female-5.webp";
import male1 from "./assets/whiteboard-hand-male-1.webp";
import male2 from "./assets/whiteboard-hand-male-2.webp";
import male3 from "./assets/whiteboard-hand-male-3.webp";
import male4 from "./assets/whiteboard-hand-male-4.webp";
import male5 from "./assets/whiteboard-hand-male-5.webp";

export type HandTone = "white" | "light" | "brown" | "deep" | "black";
export type HandModel = "male" | "female";
export const handTones: {id:HandTone;label:string}[] = [
  {id:"white",label:"Fair"},{id:"light",label:"Light"},{id:"brown",label:"Medium"},
  {id:"deep",label:"Deep"},{id:"black",label:"Dark"},
];

// Follow the narrator actually spoken in this scene, including voice overrides.
export function handForVoice(voice?: string, gender?: HandModel): HandModel {
  if (gender) return gender;
  return voice === "am_adam" || voice === "bm_george" || /^am_|^bm_|^stock_.*male/i.test(voice ?? "") ? "male" : "female";
}

const source: Record<HandModel,Record<HandTone,string>> = {
  female:{white:female1,light:female2,brown:female3,deep:female4,black:female5},
  male:{white:male1,light:male2,brown:male3,deep:male4,black:male5},
};
export const handPreviewUrl = (model:HandModel,tone:HandTone) => source[model][tone];
// Supplied artwork is 1448 x 1086. The coordinates mark the nib contact.
export const handNib = { male: { x: 188, y: 338 }, female: { x: 304, y: 280 } };
const artworkWidth = 1448, artworkHeight = 1086, drawingWidth = 520;
const loaded = new Map<string, Promise<HTMLCanvasElement>>();

// Remove paper connected to the image edges, retaining the enclosed white
// marker barrel, fingers and cuff exactly as they appear in the supplied art.
export function removePaper(pixels: Uint8ClampedArray, width: number, height: number) {
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0, tail = 0;
  function enqueue(index: number) {
    if (visited[index]) return;
    const k = index * 4;
    if (pixels[k] < 237 || pixels[k + 1] < 237 || pixels[k + 2] < 237) return;
    visited[index] = 1;
    queue[tail++] = index;
  }
  for (let x = 0; x < width; x++) { enqueue(x); enqueue((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { enqueue(y * width); enqueue(y * width + width - 1); }
  while (head < tail) {
    const index = queue[head++], x = index % width, y = Math.floor(index / width);
    pixels[index * 4 + 3] = 0;
    if (x > 0) enqueue(index - 1);
    if (x + 1 < width) enqueue(index + 1);
    if (y > 0) enqueue(index - width);
    if (y + 1 < height) enqueue(index + width);
  }
  // Feather only the pixels immediately next to the transparent paper.
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x, k = i * 4;
    if (visited[i] || ![i - 1, i + 1, i - width, i + width].some(n => visited[n])) continue;
    const whiteness = Math.min(pixels[k], pixels[k + 1], pixels[k + 2]);
    if (whiteness > 212) pixels[k + 3] = Math.round(255 * (237 - whiteness) / 25);
  }
}

export function loadDrawingHand(model: HandModel, tone: HandTone): Promise<HTMLCanvasElement> {
  const key = `${model}:${tone}`;
  let image = loaded.get(key);
  if (!image) {
    image = (async () => {
      const art = new Image();
      art.src = source[model][tone];
      await art.decode();
      const canvas = document.createElement("canvas");
      canvas.width = art.naturalWidth; canvas.height = art.naturalHeight;
      const ctx = canvas.getContext("2d", {willReadFrequently:true});
      if (!ctx) throw new Error("Could not prepare the drawing hand.");
      ctx.drawImage(art, 0, 0);
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
      removePaper(frame.data, canvas.width, canvas.height);
      ctx.putImageData(frame, 0, 0);
      const scaled = document.createElement("canvas");
      scaled.width = drawingWidth;
      scaled.height = drawingWidth * canvas.height / canvas.width;
      const pen = scaled.getContext("2d");
      if (!pen) throw new Error("Could not scale the drawing hand.");
      pen.imageSmoothingQuality = "high";
      pen.drawImage(canvas, 0, 0, scaled.width, scaled.height);
      return scaled;
    })().catch(error => { loaded.delete(key); throw error; });
    loaded.set(key, image);
  }
  return image;
}

type HandPose = { tangent: number; lift: number };

let shadowSprite: HTMLCanvasElement | undefined;

function contactShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, opacity: number) {
  if (!shadowSprite) {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 128;
    const paint = sprite.getContext("2d");
    if (!paint) return;
    const gradient = paint.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(63,45,32,1)");
    gradient.addColorStop(1, "rgba(63,45,32,0)");
    paint.fillStyle = gradient;
    paint.fillRect(0, 0, 128, 128);
    shadowSprite = sprite;
  }
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.drawImage(shadowSprite, x - rx, y - ry, rx * 2, ry * 2);
  ctx.restore();
}

export function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, model: HandModel, art: HTMLCanvasElement, pose?: HandPose) {
  const lift = Math.max(0, Math.min(1, pose?.lift ?? 0));
  const width = Math.min(ctx.canvas.width * .41, drawingWidth) * (1 + .035 * lift);
  const height = width * art.height / art.width;
  const nib = handNib[model];
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "medium";
  if (pose) {
    const wrist = Math.atan2(Math.sin(2 * pose.tangent), Math.cos(2 * pose.tangent)) / 2;
    const tilt = Math.min(Math.PI / 15, Math.max(-Math.PI / 15, wrist * .22));
    contactShadow(ctx, x + width * .26, y + height * .31 + 5 * lift, width * .22, height * .14, .17 - .085 * lift);
    contactShadow(ctx, x + 2, y + 3 + 3 * lift, 12 - 4 * lift, 6 - 2 * lift, .22 - .15 * lift);
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.drawImage(art, -nib.x * width / artworkWidth, -nib.y * height / artworkHeight, width, height);
  } else {
    ctx.drawImage(art, x - nib.x * width / artworkWidth, y - nib.y * height / artworkHeight, width, height);
  }
  ctx.restore();
}

let eraserSprite: HTMLCanvasElement | undefined;
export function drawEraser(ctx: CanvasRenderingContext2D, x: number, y: number, band: number, direction: number, opacity: number) {
  if (!eraserSprite) {
    const sprite = document.createElement("canvas");
    const width = 54, height = 204;
    sprite.width = width;
    sprite.height = height;
    const paint = sprite.getContext("2d");
    if (!paint) return;
    paint.fillStyle = "#393532";
    paint.beginPath();
    paint.roundRect(0, 4, width, height - 4, 10);
    paint.fill();
    const handle = paint.createLinearGradient(0, 0, width, 0);
    handle.addColorStop(0, "#5b554f");
    handle.addColorStop(.52, "#877a6e");
    handle.addColorStop(1, "#524b45");
    paint.fillStyle = handle;
    paint.beginPath();
    paint.roundRect(width * .07, 0, width * .86, height - 4, 11);
    paint.fill();
    eraserSprite = sprite;
  }
  const width = band * .27, height = band * 1.015;
  ctx.save();
  ctx.globalAlpha *= opacity;
  contactShadow(ctx, x - 5 * direction, y + 5, width * .86, height * .54, .24);
  ctx.translate(x - 9 * direction, y);
  ctx.rotate(.12 * direction);
  ctx.drawImage(eraserSprite, -width / 2, -height / 2, width, height);
  ctx.restore();
}
