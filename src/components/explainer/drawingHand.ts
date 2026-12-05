// Original marker-hand illustration in drawing coordinates. (0,0) is the nib contact.
export type HandTone = "white" | "brown" | "black";
const skin = {
  white: ["#f6d1b6", "#d89c7c", "#94604f", "#ffe2cc"],
  brown: ["#ba805b", "#935e41", "#674231", "#d49d7b"],
  black: ["#75503e", "#56372b", "#39261f", "#946b55"],
} as const;

function makePaths() {
  return {
    marker: new Path2D("M4 -5 L85 -90 Q89 -94 94 -90 L102 -83 Q106 -79 102 -74 L14 2 Z"),
    barrelStripe: new Path2D("M18 -14 L85 -82 L90 -78 L22 -10 Z"),
    tip: new Path2D("M0 0 L4 -8 L12 -11 L17 -5 L8 1 Z"),
    palm: new Path2D("M177 114 C154 90 145 84 127 78 C106 73 95 65 83 57 C70 50 52 44 44 37 C35 29 32 18 37 10 L48 -7 C53 -16 58 -21 65 -21 C74 -24 80 -16 84 -14 C94 -12 99 -6 107 -2 C119 4 131 9 138 20 C146 33 147 45 154 55 L209 93 Z"),
    index: new Path2D("M115 9 C103 -3 90 -15 78 -24 C70 -30 61 -32 54 -29 C45 -25 35 -16 27 -8 C23 -4 23 1 26 4 C30 8 36 6 40 3 L58 -9 C63 -12 68 -10 74 -5 L91 12"),
    grip: new Path2D("M78 37 C64 33 49 27 40 23 C31 19 26 14 27 8 C28 3 34 1 40 4 L65 13 C71 14 77 12 81 8 C86 4 93 5 98 8"),
    fingers: new Path2D("M37 26 C44 34 58 39 66 40 M47 38 C53 44 63 47 70 48 M91 52 C104 54 119 47 123 38"),
    nail: new Path2D("M28 8 Q29 4 35 6 L41 9 Q40 15 35 15 Q28 13 28 8 Z"),
    cuff: new Path2D("M150 65 Q167 73 184 56 L228 88 L186 134 L144 90 Z"),
  };
}
let paths: ReturnType<typeof makePaths> | undefined;

export function drawHand(ctx:CanvasRenderingContext2D,x:number,y:number,tone:HandTone="white") {
  const {marker, barrelStripe, tip, palm, index, grip, fingers, nail, cuff} = paths ??= makePaths();
  const [light,shade,edge,highlight]=skin[tone] ?? skin.white;
  ctx.save();
  ctx.translate(x,y);
  // Keep the grip on the paper near the right edge; reflection leaves the nib planted.
  const factor=Math.min(1,Math.max(-1,(ctx.canvas.width-x-100)/70));
  ctx.rotate((1-factor)*.65);
  ctx.lineJoin="round";ctx.lineCap="round";ctx.lineWidth=1.8;
  function shape(path:Path2D,color:string,outline:string){
    ctx.fillStyle=color;ctx.fill(path);ctx.strokeStyle=outline;ctx.stroke(path);
  }
  shape(marker,"#e5e9e8","#30353a");
  ctx.fillStyle="#71978f";ctx.fill(barrelStripe);
  shape(tip,"#252a2c","#202629");
  shape(palm,light,edge);
  shape(index,light,edge);
  shape(grip,light,edge);
  ctx.strokeStyle=shade;ctx.stroke(fingers);
  shape(nail,highlight,shade);
  shape(cuff,"#364c57","#23343b");
  ctx.restore();
}
