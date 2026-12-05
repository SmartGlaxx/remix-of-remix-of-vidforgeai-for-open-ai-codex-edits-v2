// Dark contour ink encloses the subject. Keep lit sky connected to the frame
// edges, including open gaps between limbs; fill enclosed highlights as shadow.
export function shadowInterior(rgba: Uint8ClampedArray, width: number, height: number) {
  const count = width * height;
  const outside = new Uint8Array(count);
  const queue = new Int32Array(count);
  let tail = 0;
  function visit(i: number) {
    if (outside[i]) return;
    const k = i * 4;
    if (.2126 * rgba[k] + .7152 * rgba[k + 1] + .0722 * rgba[k + 2] < 94) return;
    outside[i] = 1;
    queue[tail++] = i;
  }
  for (let x = 0; x < width; x++) { visit(x); visit(count - width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  for (let head = 0; head < tail; head++) {
    const i = queue[head], x = i % width;
    if (x > 0) visit(i - 1);
    if (x + 1 < width) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i + width < count) visit(i + width);
  }
  return outside;
}

// Grade the source once. Leave captions and motion composited at full quality.
export function silhouettePlate(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d")!;
  const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
  ctx.drawImage(image, (canvas.width-image.width*scale)/2, (canvas.height-image.height*scale)/2, image.width*scale, image.height*scale);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const outside = shadowInterior(pixels.data, canvas.width, canvas.height);
  const palette = [[10,9,17],[57,43,72],[130,92,112],[224,151,102],[255,212,143]];
  for (let i=0; i<pixels.data.length; i+=4) {
    const luma = .2126*pixels.data[i]+.7152*pixels.data[i+1]+.0722*pixels.data[i+2];
    const rgb = palette[!outside[i/4]?0:luma<126?1:luma<162?2:luma<203?3:4];
    pixels.data[i]=rgb[0]; pixels.data[i+1]=rgb[1]; pixels.data[i+2]=rgb[2];
  }
  ctx.putImageData(pixels,0,0);
  return canvas;
}
