// Standard sRGB to CIELAB (D65). Cache the channel transfer curve so each
// visited pixel needs only the three XYZ-to-Lab conversions.
const linear = Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
});
const curve = (v: number) => v > 216 / 24389 ? Math.cbrt(v) : (24389 / 27 * v + 16) / 116;

function lab(r: number, g: number, b: number) {
  const a = linear[r], c = linear[g], d = linear[b];
  const x = curve((.4124564 * a + .3575761 * c + .1804375 * d) / .95047);
  const y = curve(.2126729 * a + .7151522 * c + .072175 * d);
  const z = curve((.0193339 * a + .119192 * c + .9503041 * d) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const distance = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const threshold = 35 ** 2;

export function knockOutBoardBackground(pixels: Uint8ClampedArray, width: number, height: number, preserveLightInk = false) {
  if (!width || !height) return;
  const size = width * height;
  const samples = [0, width - 1, size - width, size - 1];
  const pureWhite = preserveLightInk && samples.filter(p => Math.min(...pixels.subarray(4 * p, 4 * p + 3)) >= 250).length >= 3;
  const corners = samples.map(p => lab(pixels[4 * p], pixels[4 * p + 1], pixels[4 * p + 2]));
  // A subject may touch one corner. Prefer the three agreeing samples if present.
  const consensus = corners.filter(corner => corners.filter(other => distance(corner, other) <= threshold).length >= 3);
  const backgrounds = consensus.length >= 3 ? consensus : corners;
  const seen = new Uint8Array(size);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  function visit(p: number) {
    if (seen[p]) return;
    seen[p] = 1;
    const i = p * 4, r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const neutral = .2126 * r + .7152 * g + .0722 * b > 220 && (max - min) / max < .15;
    if (pureWhite) {
      // Only remove near-white paper when the corners already confirm it.
      // The wider legacy tolerance would sweep across pale fabric and graphite.
      if (min < 245 || max - min > 8) return;
    } else if (preserveLightInk || !neutral) {
      const color = lab(r, g, b);
      const allowance = preserveLightInk ? 8 ** 2 : threshold;
      if (!backgrounds.some(background => distance(color, background) <= allowance)) return;
    }
    pixels[i] = pixels[i + 1] = pixels[i + 2] = 255;
    queue[tail++] = p;
  }
  for (let x = 0; x < width; x++) { visit(x); visit(size - width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  while (head < tail) {
    const p = queue[head++], x = p % width;
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < size - width) visit(p + width);
  }
}
