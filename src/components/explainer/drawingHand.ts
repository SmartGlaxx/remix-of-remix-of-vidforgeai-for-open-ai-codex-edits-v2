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
      return canvas;
    })().catch(error => { loaded.delete(key); throw error; });
    loaded.set(key, image);
  }
  return image;
}

export function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, model: HandModel, art: HTMLCanvasElement) {
  const width = Math.min(ctx.canvas.width * .41, 520);
  const height = width * art.height / art.width;
  const nib = handNib[model];
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(art, x - nib.x * width / art.width, y - nib.y * height / art.height, width, height);
  ctx.restore();
}
