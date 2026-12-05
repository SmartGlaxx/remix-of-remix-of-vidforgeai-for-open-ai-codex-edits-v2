import { expect, it, vi } from "vitest";
import { drawHand, handForVoice, handNib, handPreviewUrl, handTones, removePaper } from "./drawingHand";

it("picks the male artwork for male narration and the female artwork otherwise", () => {
  expect(handForVoice("bm_george")).toBe("male");
  expect(handForVoice("am_adam")).toBe("male");
  for (const voice of ["stock_ava_en_us", "stock_dorit_en_us", "af_heart", "bf_emma"])
    expect(handForVoice(voice)).toBe("female");
  expect(handForVoice("stock_custom_en_us","male")).toBe("male");
});

it("uses ten distinct supplied hands instead of tinting a common image",()=>{
  const paths=handTones.flatMap(({id})=>[handPreviewUrl("female",id),handPreviewUrl("male",id)]);
  expect(handTones).toHaveLength(5);
  expect(new Set(paths).size).toBe(10);
  expect(paths.every(path=>path.endsWith(".webp"))).toBe(true);
});

it.each(["male", "female"] as const)("plants the %s marker nib on the current stroke", model => {
  const drawImage = vi.fn();
  const ctx = {canvas:{width:1280,height:720},save:vi.fn(),restore:vi.fn(),drawImage} as unknown as CanvasRenderingContext2D;
  const art = {width:1448,height:1086} as HTMLCanvasElement;
  drawHand(ctx,640,360,model,art);
  const [,left,top,width,height] = drawImage.mock.calls[0];
  expect(left+handNib[model].x*width/art.width).toBeCloseTo(640);
  expect(top+handNib[model].y*height/art.height).toBeCloseTo(360);
});

it("clears the connected white paper while retaining a white marker inside its outline", () => {
  const width = 7, height = 7;
  const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 1; y < 6; y++) for (let x = 1; x < 6; x++) {
    const k = (y * width + x) * 4;
    pixels[k] = pixels[k + 1] = pixels[k + 2] = 20;
  }
  const marker = (3 * width + 3) * 4;
  pixels[marker] = pixels[marker + 1] = pixels[marker + 2] = 255;
  removePaper(pixels, width, height);
  expect(pixels[3]).toBe(0);
  expect(pixels[marker + 3]).toBe(255);
});
