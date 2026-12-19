import { boardHeight, boardWidth, type BoardPoint } from "./boardGeometry";
import { boardPointAt, penArc, type BoardMotion, type BoardTimeline } from "./boardTimeline";
import { drawHand, drawEraser, type HandModel } from "./drawingHand";

type BoardHand = { model: HandModel; art: HTMLCanvasElement };
type BoardEffect = "board_erase" | "board_pan";

function layer(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create a whiteboard layer.");
  return ctx;
}

const surfaces = new Map<string, HTMLCanvasElement>();
function boardSurface(width: number, height: number) {
  const key = width + "x" + height;
  const saved = surfaces.get(key);
  if (saved) return saved;
  const board = layer(width, height);
  const matte = board.createRadialGradient(width * .44, height * .38, 0, width * .5, height * .5, Math.hypot(width, height) * .63);
  matte.addColorStop(0, "#fffefa");
  matte.addColorStop(.61, "#fcfbf7");
  matte.addColorStop(1, "#ece6db");
  board.fillStyle = matte;
  board.fillRect(0, 0, width, height);
  const texture = layer(83, 79);
  const pixels = texture.createImageData(83, 79);
  let seed = 16807;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = Math.imul(seed, 48271) >>> 0;
    pixels.data[i] = 124;
    pixels.data[i + 1] = 113;
    pixels.data[i + 2] = 97;
    pixels.data[i + 3] = (seed >>> 25) % 6;
  }
  texture.putImageData(pixels, 0, 0);
  const pattern = board.createPattern(texture.canvas, "repeat");
  if (pattern) {
    board.fillStyle = pattern;
    board.fillRect(0, 0, width, height);
  }
  surfaces.set(key, board.canvas);
  return board.canvas;
}

function trace(ctx: CanvasRenderingContext2D, motion: BoardMotion, start: number, end: number) {
  const first = boardPointAt(motion, start), last = boardPointAt(motion, end);
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = first.segment; i < last.segment; i++) ctx.lineTo(motion.path[i].x, motion.path[i].y);
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

export function createBoardRenderer(image: HTMLImageElement, timeline: BoardTimeline, width: number, height: number) {
  const fit = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const w = image.naturalWidth * fit, h = image.naturalHeight * fit;
  const left = (width - w) / 2, top = (height - h) / 2, sx = w / boardWidth, sy = h / boardHeight;
  const surface = boardSurface(width, height), outline = layer(width, height), fill = layer(width, height);
  const mask = new Map<number, Path2D>();
  const texture = fill.createPattern(image, "no-repeat");
  texture?.setTransform(new DOMMatrix().scale(boardWidth / image.naturalWidth, boardHeight / image.naturalHeight));
  for (const { stroke, path } of [...timeline.initial, ...timeline.marks]) {
    if (!stroke.perimeter || stroke.component === undefined) continue;
    const clip = mask.get(stroke.component) ?? new Path2D();
    clip.moveTo(path[0].x, path[0].y);
    path.slice(1).forEach(p => clip.lineTo(p.x, p.y));
    clip.closePath();
    mask.set(stroke.component, clip);
  }
  const toScreen = (p: BoardPoint) => ({ x: left + p.x * sx, y: top + p.y * sy });
  let completed = 0;
  function paint(ctx: CanvasRenderingContext2D, motion: BoardMotion, progress: number) {
    if (!(progress > 0)) return;
    const { stroke } = motion;
    const hatch = stroke.phase === "fill";
    ctx.save();
    ctx.translate(left, top);
    ctx.scale(sx, sy);
    const clip = hatch && stroke.component !== undefined ? mask.get(stroke.component) : undefined;
    if (clip) ctx.clip(clip, "evenodd");
    ctx.strokeStyle = hatch && texture ? texture : stroke.color;
    ctx.globalAlpha = hatch ? .72 : .96;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const width = hatch ? 2.85 : stroke.perimeter ? 1.05 : .77;
    // Pressure ramps widen each partial path off the nib and taper its end.
    for (const [start, end, pressure] of [[0, .04, .73], [.04, .12, .91], [.12, .90, 1], [.90, .97, .88], [.97, 1, .69]]) {
      if (start >= progress) break;
      ctx.lineWidth = width * pressure;
      trace(ctx, motion, start, Math.min(progress, end));
    }
    ctx.restore();
  }
  function commit(motion: BoardMotion) {
    paint(motion.stroke.phase === "outline" ? outline : fill, motion, 1);
  }
  function reset() {
    outline.clearRect(0, 0, width, height);
    fill.clearRect(0, 0, width, height);
    completed = 0;
    timeline.initial.forEach(commit);
  }
  reset();
  function draw(ctx: CanvasRenderingContext2D, time: number, hand?: BoardHand) {
    const { marks } = timeline;
    if (completed && time < marks[completed - 1].end) reset();
    while (completed < marks.length && time >= marks[completed].end) commit(marks[completed++]);
    const active = marks[completed];
    const fraction = active && time >= active.start ? (time - active.start) / (active.end - active.start) : 0;
    ctx.drawImage(surface, 0, 0);
    ctx.drawImage(fill.canvas, 0, 0);
    if (active && active.stroke.phase !== "outline") paint(ctx, active, fraction);
    ctx.drawImage(outline.canvas, 0, 0);
    if (active?.stroke.phase === "outline") paint(ctx, active, fraction);
    if (!hand || !marks.length) return;
    const last = marks[completed - 1];
    const travelAngle = (from: BoardPoint, to: BoardPoint) => Math.atan2((to.y - from.y) * sy, (to.x - from.x) * sx);
    let pose: BoardPoint | undefined, tangent = 0, lift = 0;
    if (active && time >= active.start) {
      const point = boardPointAt(active, fraction);
      pose = point;
      tangent = travelAngle(boardPointAt(active, fraction - .018), boardPointAt(active, fraction + .018));
    } else if (active && time >= active.liftStart) {
      const t = (time - active.liftStart) / (active.start - active.liftStart);
      pose = penArc(active.from, active.path[0], t);
      tangent = travelAngle(penArc(active.from, active.path[0], Math.max(0, t - .018)),
        penArc(active.from, active.path[0], Math.min(1, t + .018)));
      lift = Math.sin(Math.PI * t);
    } else if (last && active) {
      const at = last.path[last.path.length - 1];
      const rest = Math.sin(Math.PI * Math.min(1, (time - last.end) / (active.liftStart - last.end)));
      pose = { x: at.x + rest * 2.4, y: at.y + rest * 3.2 };
      lift = .62 * rest;
    } else if (last && timeline.exit) {
      const span = Math.min(.42, timeline.duration - last.end);
      if (span > 0 && time < last.end + span) {
        const t = (time - last.end) / span;
        pose = penArc(last.path[last.path.length - 1], { x: boardWidth + 40, y: boardHeight + 34 }, t);
        tangent = .6;
        lift = Math.min(1, t * 3);
      }
    } else {
      const resting = last?.path.at(-1) ?? timeline.initial.at(-1)?.path.at(-1);
      if (resting) {
        pose = { x: resting.x + 2.4, y: resting.y + 3.2 };
        lift = .62;
      }
    }
    if (pose) {
      const { x, y } = toScreen(pose);
      drawHand(ctx, x, y, hand.model, hand.art, { tangent, lift });
    }
  }
  return { draw };
}

export function finishedBoard(image: HTMLImageElement, timeline: BoardTimeline, width: number, height: number) {
  const plate = layer(width, height);
  createBoardRenderer(image, timeline, width, height).draw(plate, timeline.duration);
  return plate.canvas;
}

export function drawBoardTransition(ctx: CanvasRenderingContext2D, previous: HTMLCanvasElement, progress: number, effect: BoardEffect) {
  if (progress >= 1) return;
  const { width, height } = previous;
  const ease = progress * progress * (3 - 2 * progress);
  if (effect === "board_pan") {
    const shift = ease * width;
    ctx.drawImage(boardSurface(width, height), width - shift, 0);
    ctx.drawImage(previous, -shift, 0);
    return;
  }
  const passes = 3, band = height / passes;
  const pass = Math.min(passes - 1, Math.floor(progress * passes));
  const t = progress * passes - pass, sweep = t * t * (3 - 2 * t);
  const forward = pass % 2 === 0;
  const edge = width * (forward ? sweep : 1 - sweep);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, (pass + 1) * band, width, height - (pass + 1) * band);
  ctx.rect(forward ? edge : 0, pass * band, forward ? width - edge : edge, band);
  ctx.clip();
  ctx.drawImage(previous, 0, 0);
  ctx.restore();
  const inOut = Math.min(1, progress * 20, (1 - progress) * 18);
  const bend = t < .2 && pass > 0 ? -.5 * (1 - t / .2) ** 2 :
    t > .8 && pass < passes - 1 ? .5 * ((t - .8) / .2) ** 2 : 0;
  drawEraser(ctx, edge, (pass + .5 + bend) * band, band, forward ? 1 : -1, inOut);
}

export function markerFoley(ctx: AudioContext, timeline: BoardTimeline) {
  const intervals = timeline.marks.filter(mark => mark.end - mark.start > .018 && mark.length > .2);
  if (!intervals.length) return;
  const sampleRate = 12000;
  const buffer = ctx.createBuffer(1, Math.ceil(intervals[intervals.length - 1].end * sampleRate), sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = 28411;
  for (const { start, end, length, stroke } of intervals) {
    const first = Math.ceil(start * sampleRate), after = Math.min(samples.length, Math.floor(end * sampleRate));
    const speed = Math.min(1, length / (end - start) / 155);
    const squeak = stroke.phase === "outline" ? .003 : .0015;
    let previous = 0;
    for (let i = first; i < after; i++) {
      seed = Math.imul(seed, 1664525) + 1013904223 | 0;
      const noise = seed / 2147483648;
      const edge = Math.min(1, (i - first) / 140, (after - i) / 180);
      const oscillator = Math.sin(i * (0.58 + .18 * speed)) * Math.sin(i * .0028) ** 6;
      samples[i] = edge * ((noise - previous * .78) * (.006 + speed * .006) + oscillator * squeak);
      previous = noise;
    }
  }
  return buffer;
}
