// Grade the source once. Leave captions and motion composited at full quality.
export function silhouettePlate(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d")!;
  const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
  ctx.drawImage(image, (canvas.width-image.width*scale)/2, (canvas.height-image.height*scale)/2, image.width*scale, image.height*scale);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const palette = [[10,9,17],[57,43,72],[130,92,112],[224,151,102],[255,212,143]];
  for (let i=0; i<pixels.data.length; i+=4) {
    const luma = .2126*pixels.data[i]+.7152*pixels.data[i+1]+.0722*pixels.data[i+2];
    const rgb = palette[luma<94?0:luma<126?1:luma<162?2:luma<203?3:4];
    pixels.data[i]=rgb[0]; pixels.data[i+1]=rgb[1]; pixels.data[i+2]=rgb[2];
  }
  ctx.putImageData(pixels,0,0);
  return canvas;
}
