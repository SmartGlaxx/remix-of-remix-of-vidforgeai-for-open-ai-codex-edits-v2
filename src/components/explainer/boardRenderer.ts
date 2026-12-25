import { boardHeight, boardWidth, type BoardPoint } from "./boardGeometry";
import { boardPointAt, penArc, type BoardMotion, type BoardTimeline } from "./boardTimeline";
import { drawHand, drawEraser, type HandModel } from "./drawingHand";
import { isWhiteboardTransition } from "./whiteboardTransitions.mjs";

type BoardHand = { model: HandModel; art: HTMLCanvasElement };

const pressureRamps = [[0, .04, .73], [.04, .12, .91], [.12, .90, 1], [.90, .97, .88], [.97, 1, .69]] as const;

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
  board.fillStyle = "#ffffff";
  board.fillRect(0, 0, width, height);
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
    for (const [start, end, pressure] of pressureRamps) {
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

const slides = {
  board_pan: [-1, 0], slide_left: [-1, 0], slide_right: [1, 0],
  push_left: [-1, 0], push_right: [1, 0], push_up: [0, -1], push_down: [0, 1],
} as const;

function paintErase(ctx: CanvasRenderingContext2D, previous: HTMLCanvasElement, progress: number) {
  const { width, height } = previous;
  const passes = 3, band = height / passes;
  const pass = Math.min(passes - 1, Math.floor(progress * passes));
  const t = progress * passes - pass;
  const forward = pass % 2 === 0;
  const edge = width * (forward ? t : 1 - t);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, (pass + 1) * band, width, height - (pass + 1) * band);
  ctx.rect(forward ? edge : 0, pass * band, forward ? width - edge : edge, band);
  ctx.clip();
  ctx.drawImage(previous, 0, 0);
  ctx.restore();
  // Keep the horizontal pass at speed and round the turn into the adjoining band.
  const bend = t < .2 && pass > 0 ? -.5 * (1 - t / .2) ** 2 :
    t > .8 && pass < passes - 1 ? .5 * ((t - .8) / .2) ** 2 : 0;
  drawEraser(ctx, edge, (pass + .5 + bend) * band, band, forward ? 1 : -1, Math.min(1, progress * 16, (1 - progress) * 14));
}

export function drawBoardTransition(ctx: CanvasRenderingContext2D, previous: HTMLCanvasElement, progress: number, requested: unknown) {
  if (requested === "cut" || requested === "none") return;
  const effect = typeof requested === "string" && isWhiteboardTransition(requested) ? requested : "slide_left";
  const { width, height } = previous;
  const p = Math.max(0, Math.min(1, progress));
  // A small sinusoidal adjustment keeps both endpoints moving. The board
  // starts promptly, then decelerates into the new page.
  const eased = p + .16 * Math.sin(Math.PI * p);
  const surface = boardSurface(width, height);
  // Every effect owns the full canvas, even where the prior plate is clipped.
  ctx.drawImage(surface, 0, 0);
  if (p === 0) { ctx.drawImage(previous, 0, 0); return; }
  if (p === 1) return;
  if (effect in slides) {
    const [x, y] = slides[effect as keyof typeof slides];
    ctx.drawImage(previous, x * width * eased, y * height * eased);
    if (effect.startsWith("push")) {
      // A moving seam makes two adjacent boards readable even on near-white art.
      ctx.save();
      ctx.fillStyle = "rgba(49, 41, 34, .13)";
      if (x) ctx.fillRect(width * (x < 0 ? 1 - eased : eased) - 1, 0, 2, height);
      else ctx.fillRect(0, height * (y < 0 ? 1 - eased : eased) - 1, width, 2);
      ctx.restore();
    }
    return;
  }
  if (effect === "board_erase") {
    paintErase(ctx, previous, p);
    return;
  }
  ctx.save();
  switch (effect) {
    case "drop_down":
    case "mount_up": {
      const scale = 1 - .10 * eased;
      const y = effect === "drop_down" ? height * eased : height * (1 - eased - scale);
      ctx.drawImage(previous, width * (1 - scale) / 2, y, width * scale, height * scale);
      break;
    }
    case "diagonal_wipe_tl":
    case "diagonal_wipe_tr": {
      ctx.drawImage(previous, 0, 0);
      if (effect === "diagonal_wipe_tr") { ctx.translate(width, 0); ctx.scale(-1, 1); }
      const edge = 2 * eased;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(edge * width, 0); ctx.lineTo(0, edge * height);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(surface, 0, 0);
      break;
    }
    case "curtain_open": {
      const half = width / 2, shift = half * eased;
      ctx.drawImage(previous, 0, 0, half, height, -shift, 0, half, height);
      ctx.drawImage(previous, half, 0, half, height, half + shift, 0, half, height);
      break;
    }
    case "iris_reveal":
      ctx.drawImage(previous, 0, 0);
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, Math.hypot(width, height) * eased / 2, 0, 2 * Math.PI);
      ctx.clip();
      ctx.drawImage(surface, 0, 0);
      break;
    case "paper_peel": {
      const fold = width * (1 - eased);
      const curl = Math.min(width * .09, fold, width - fold);
      ctx.drawImage(previous, 0, 0, fold, height, 0, 0, fold, height);
      ctx.beginPath();
      ctx.moveTo(fold - curl, 0); ctx.lineTo(fold, 0); ctx.lineTo(fold + curl, height);
      ctx.lineTo(fold - curl, height); ctx.closePath();
      ctx.fillStyle = "#eeeae6";
      ctx.fill();
      ctx.fillStyle = "rgba(65, 52, 43, .12)";
      ctx.fillRect(fold - curl, 0, Math.min(4, curl), height);
      break;
    }
    case "zoom_out_fade": {
      const scale = 1 - .2 * eased;
      ctx.globalAlpha *= 1 - eased;
      ctx.drawImage(previous, width * (1 - scale) / 2, height * (1 - scale) / 2, width * scale, height * scale);
      break;
    }
    case "soft_dissolve":
      ctx.globalAlpha *= 1 - eased;
      ctx.drawImage(previous, 0, 0);
      break;
  }
  ctx.restore();
}

export function markerFoley(ctx: Pick<BaseAudioContext, "createBuffer">, timeline: BoardTimeline) {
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
