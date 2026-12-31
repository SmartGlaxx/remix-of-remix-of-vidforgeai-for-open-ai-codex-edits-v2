import { boardHeight, boardWidth, type BoardPoint } from "./boardGeometry";
import { placeLetteringPoint, type BoardLetteringArtwork } from "./boardLettering";
import { boardPointAt, penArc, type BoardLetteringSweep, type BoardLetteringTiming, type BoardMark, type BoardMotion, type BoardTimeline } from "./boardTimeline";
import { drawHand, drawEraser, type HandModel } from "./drawingHand";
import { getWhiteboardStyle } from "./whiteboardStyles.mjs";
import { whiteboardFloatOffset, withWhiteboardCamera, type WhiteboardCamera } from "./whiteboardMotion";
import { isWhiteboardTransition } from "./whiteboardTransitions.mjs";

type BoardHand = { model: HandModel; art: HTMLCanvasElement };

export function withBoardPalette(ctx: CanvasRenderingContext2D, style: string | undefined, draw: () => void) {
  if (!getWhiteboardStyle(style).monochrome || ctx.filter === "grayscale(1)") {
    draw();
    return;
  }
  ctx.save();
  ctx.filter = "grayscale(1)";
  try {
    draw();
  } finally {
    ctx.restore();
  }
}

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

function trace(ctx: CanvasRenderingContext2D, motion: BoardMotion, progress: number) {
  const first = motion.path[0], last = boardPointAt(motion, progress);
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < last.segment; i++) ctx.lineTo(motion.path[i].x, motion.path[i].y);
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

function letteringProgress(sweep: BoardLetteringSweep, time:number) {
  return Math.max(0,Math.min(1,(time-sweep.start)/(sweep.end-sweep.start)));
}

function paintLettering(
  ctx:CanvasRenderingContext2D, art:BoardLetteringArtwork, timing:BoardLetteringTiming, time:number,
) {
  const { bitmap } = art;
  const index = timing.sweeps?.findIndex(sweep => time < sweep.end) ?? -1;
  const row = art.lines[index];
  const sweep = timing.sweeps?.[index];
  const progress = sweep ? letteringProgress(sweep,time) : 1;
  if (index === 0 && progress <= 0) return;
  const top = -bitmap.height/2;
  ctx.save();
  ctx.translate(art.x,art.y);
  if (art.angle) ctx.rotate(art.angle);
  if (row) {
    ctx.beginPath();
    if (row.top > 0) ctx.rect(0,top,bitmap.width,row.top);
    if (progress > 0) ctx.rect(0,top+row.top,bitmap.width*progress,row.height);
    ctx.clip();
  }
  ctx.drawImage(bitmap,0,top);
  ctx.restore();
}

function letteringHand(
  art:BoardLetteringArtwork, sweeps:BoardLetteringSweep[], time:number,
  origin:BoardPoint | undefined, exit:BoardPoint | undefined, duration:number,
) {
  const x = art.bitmap.width;
  const index = sweeps.findIndex(sweep => time < sweep.end);
  if (index >= 0) {
    const sweep = sweeps[index], y = art.lines[index].centerY;
    if (time < sweep.liftStart) return;
    if (time >= sweep.start) {
      return {point:placeLetteringPoint(art,{x:x*letteringProgress(sweep,time),y}),tangent:art.angle,lift:0};
    }
    const target = placeLetteringPoint(art,{x:0,y});
    const phase = (time-sweep.liftStart)/(sweep.start-sweep.liftStart);
    const lift = Math.sin(Math.PI*phase);
    if (index === 0) {
      const previous = origin ?? {x:target.x-18,y:target.y+14};
      return {point:penArc(previous,target,phase),tangent:Math.atan2(target.y-previous.y,target.x-previous.x),lift};
    }
    // Return to the left edge of the next line with the pen lifted.
    const progress = phase*phase*(3-2*phase);
    const previousY = art.lines[index-1].centerY;
    const point = placeLetteringPoint(art,{x:x*(1-progress),y:previousY+(y-previousY)*progress});
    return {point,tangent:art.angle,lift};
  }
  const last = placeLetteringPoint(art,{x,y:art.lines.at(-1)!.centerY});
  const end = sweeps.at(-1)!.end;
  const span = Math.min(.22,duration-end);
  if (exit && span>0 && time<end+span) {
    const phase = (time-end)/span;
    return {point:penArc(last,exit,phase),tangent:.6,lift:Math.min(1,phase*4)};
  }
  return exit ? undefined : {point:last,tangent:art.angle,lift:.65};
}

function createSweepRenderer(image: HTMLImageElement | HTMLCanvasElement, timeline: BoardTimeline, width: number, height: number, style?: string, floatObjects = false, motionInset = false, lettering?: BoardLetteringArtwork) {
  const plan = timeline.artworkSweeps!;
  const drawWidth = motionInset ? Math.floor(width*.63) : width;
  const iw = "naturalWidth" in image ? image.naturalWidth : image.width;
  const ih = "naturalHeight" in image ? image.naturalHeight : image.height;
  const scale = Math.min(drawWidth/iw,height/ih), w = iw*scale, h = ih*scale;
  const left = (drawWidth-w)/2, top = (height-h)/2;
  const surface = boardSurface(width,height);
  const timing = timeline.lettering;
  const sweeps = plan.sweeps.map(sweep => {
    const shape = new Path2D();
    sweep.region.forEach(({x,y},i) => {
      if (i) shape.lineTo(left+x*w,top+y*h);
      else shape.moveTo(left+x*w,top+y*h);
    });
    shape.closePath();
    return {...sweep,shape};
  });
  return { draw(ctx: CanvasRenderingContext2D, time: number, hand?: BoardHand) {
    withBoardPalette(ctx,style,() => {
      ctx.drawImage(surface,0,0);
      const behind = lettering?.heading.layer === "behind";
      if (behind && timing) paintLettering(ctx,lettering,timing,time);
      const active = sweeps.find(sweep=>time < sweep.end);
      const floating = floatObjects && active && active === sweeps[0] && sweeps.length > 1 && time >= active.start
        ? whiteboardFloatOffset((time-active.start)/(active.end-active.start),-height) : 0;
      function paint(right: number, region?: Path2D, displacement = 0) {
        if (right <= 0) return;
        ctx.save();
        if (displacement) ctx.translate(0,displacement);
        if (region) ctx.clip(region);
        ctx.beginPath();
        ctx.rect(0,0,left+right*w,height);
        ctx.clip();
        // White pixels remain transparent to typography under the artwork.
        if (behind) ctx.globalCompositeOperation = "multiply";
        ctx.drawImage(image,left,top,w,h);
        ctx.restore();
      }
      if (!active) paint(plan.to);
      else {
        paint(plan.from);
        for (const sweep of sweeps) {
          if (time <= sweep.start) continue;
          const progress = Math.min(1,(time-sweep.start)/(sweep.end-sweep.start));
          paint(sweep.left+(sweep.right-sweep.left)*progress,sweep.shape,sweep===active ? floating : 0);
        }
      }
      if (lettering && !behind && timing) paintLettering(ctx,lettering,timing,time);
      if (!hand) return;
      const letters = timing?.sweeps;
      const motion = lettering && letters && time >= letters[0].liftStart && time < letters.at(-1)!.end
        ? letteringHand(lettering,letters,time,undefined,undefined,timeline.duration) : undefined;
      if (motion) drawHand(ctx,motion.point.x,motion.point.y,hand.model,hand.art,{tangent:motion.tangent,lift:motion.lift});
      else if (active && time >= active.start) {
        const progress = (time-active.start)/(active.end-active.start);
        drawHand(ctx,left+w*(active.left+(active.right-active.left)*progress),top+h*active.y+floating,hand.model,hand.art,{tangent:0,lift:0});
      }
    });
  } };
}

export function createBoardRenderer(image: HTMLImageElement | HTMLCanvasElement, timeline: BoardTimeline, width: number, height: number, style?: string, floatObjects = false, traceOnly = false, motionInset = false, lettering?:BoardLetteringArtwork) {
  if (timeline.artworkSweeps) return createSweepRenderer(image,timeline,width,height,style,floatObjects,motionInset,lettering);
  const iw = "naturalWidth" in image ? image.naturalWidth : image.width;
  const ih = "naturalHeight" in image ? image.naturalHeight : image.height;
  const drawWidth = motionInset ? Math.floor(width * .63) : width;
  const fit = Math.min(drawWidth / iw, height / ih);
  const w = iw * fit, h = ih * fit;
  const left = (drawWidth - w) / 2, top = (height - h) / 2, sx = w / boardWidth, sy = h / boardHeight;
  const surface = boardSurface(width, height), revealed = layer(width, height), composite = layer(width, height);
  const regions = new Map<number, Path2D>();
  const lastMotion = new Map<number, BoardMotion>();
  for (const motion of [...timeline.initial, ...timeline.marks]) {
    const { stroke, path } = motion;
    if (stroke.component === undefined) continue;
    lastMotion.set(stroke.component, motion);
    if (!stroke.perimeter) continue;
    const region = regions.get(stroke.component) ?? new Path2D();
    region.moveTo(path[0].x, path[0].y);
    for (const { x, y } of path.slice(1)) region.lineTo(x, y);
    region.closePath();
    regions.set(stroke.component, region);
  }
  // Move one compact, isolated component per beat. Full-board outlines,
  // backgrounds and portions already drawn on a shared board stay in place.
  const marks = timeline.marks;
  const existingComponents = new Set(timeline.initial.map(motion => motion.stroke.component));
  const lastMarkByComponent = new Map<number, number>();
  if (floatObjects) marks.forEach(({ stroke }, i) => {
    if (stroke.component !== undefined) lastMarkByComponent.set(stroke.component, i);
  });
  const entrance = floatObjects ? marks.findIndex((mark, i) => {
    const id = mark.stroke.component;
    if (id === undefined || existingComponents.has(id) || !regions.has(id) || marks[i - 1]?.stroke.component === id) return false;
    const last = lastMarkByComponent.get(id) ?? -1;
    if (last < i || marks[last].end - mark.start < .48 || marks.slice(i, last + 1).some(item => item.stroke.component !== id)) return false;
    const path = mark.path;
    const xs = path.map(p => p.x), ys = path.map(p => p.y);
    const spanX = Math.max(...xs) - Math.min(...xs), spanY = Math.max(...ys) - Math.min(...ys);
    return spanX >= boardWidth * .075 && spanY >= boardHeight * .09 && spanX <= boardWidth * .42 && spanY <= boardHeight * .5;
  }) : -1;
  const floatingId = marks[entrance]?.stroke.component;
  const floatEnd = floatingId === undefined ? -1 : lastMarkByComponent.get(floatingId) ?? -1;
  const floatStartTime = marks[entrance]?.start ?? Infinity, floatEndTime = marks[floatEnd]?.end ?? -Infinity;
  const floatMask = entrance >= 0 ? layer(width, height) : undefined;
  const toScreen = (p: BoardPoint) => ({ x: left + p.x * sx, y: top + p.y * sy });
  const letteringTiming = timeline.lettering;
  let completed = 0, floated = entrance;

  // The sample paths only control visibility. All visible color and texture
  // come from the original artwork at the output resolution.
  function reveal(ctx: CanvasRenderingContext2D, motion: BoardMotion, progress: number) {
    if (progress <= 0) return;
    const id = motion.stroke.component;
    const region = id === undefined ? undefined : regions.get(id);
    ctx.save();
    ctx.translate(left, top);
    ctx.scale(sx, sy);
    if (!traceOnly && id !== undefined && region && progress === 1 && lastMotion.get(id) === motion) {
      ctx.fill(region, "evenodd");
    } else {
      if (region) ctx.clip(region, "evenodd");
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = motion.stroke.brushWidth ?? (motion.stroke.phase === "fill" ? 5.5 : motion.stroke.frame ? 2 : region ? traceOnly ? 1.8 : 3 : 1.8);
      trace(ctx, motion, progress);
    }
    ctx.restore();
  }
  const staticMask = floatMask ? layer(width, height) : undefined;
  if (staticMask) {
    timeline.initial.forEach(motion => reveal(staticMask, motion, 1));
    for (let i = 0; i < entrance; i++) reveal(staticMask, marks[i], 1);
  }
  function reset() {
    revealed.clearRect(0, 0, width, height);
    completed = 0;
    floated = entrance;
    floatMask?.clearRect(0, 0, width, height);
    timeline.initial.forEach(motion => reveal(revealed, motion, 1));
  }
  reset();

  function paintMask(ctx: CanvasRenderingContext2D, mask: HTMLCanvasElement, active?: BoardMark, fraction = 0, dy = 0) {
    composite.globalCompositeOperation = "copy";
    composite.drawImage(mask, 0, 0);
    composite.globalCompositeOperation = "source-over";
    if (active) reveal(composite, active, fraction);
    composite.globalCompositeOperation = "source-in";
    composite.drawImage(image, left, top, w, h);
    ctx.drawImage(composite.canvas, 0, dy);
  }

  function draw(ctx: CanvasRenderingContext2D, time: number, hand?: BoardHand) {
    if (completed && time < marks[completed - 1].end) reset();
    while (completed < marks.length && time >= marks[completed].end) reveal(revealed, marks[completed++], 1);
    const active = marks[completed];
    const fraction = active && time >= active.start ? (time - active.start) / (active.end - active.start) : 0;
    ctx.drawImage(surface, 0, 0);
    if (lettering?.heading.layer === "behind" && letteringTiming) paintLettering(ctx,lettering,letteringTiming,time);
    let shift = 0;
    if (!traceOnly && !active && timeline.exit) {
      // The final board also shows fine edges and light details that fell
      // below the stroke sampler's threshold. Shared boards finish only
      // after the last segment, when no future objects remain to be shown.
      ctx.drawImage(image, left, top, w, h);
    } else if (floatMask && staticMask && time >= floatStartTime && time < floatEndTime) {
      // Compose each layer from source pixels so the moving object stays
      // transparent around its traced edges and lands on its original spot.
      if (entrance || timeline.initial.length) paintMask(ctx, staticMask.canvas);
      while (floated < completed) reveal(floatMask, marks[floated++], 1);
      const flight = Math.min(1.15, floatEndTime - floatStartTime);
      shift = whiteboardFloatOffset((time - floatStartTime) / flight, -height);
      paintMask(ctx, floatMask.canvas, active, fraction, shift);
    } else if (completed || timeline.initial.length || fraction > 0) {
      paintMask(ctx, revealed.canvas, active, fraction);
    }
    if (lettering?.heading.layer === "front" && letteringTiming) paintLettering(ctx,lettering,letteringTiming,time);
    if (!hand) return;
    const last = marks[completed - 1];
    const sweeps = letteringTiming?.sweeps;
    if (lettering && sweeps && time>=sweeps[0].liftStart) {
      const previous=last?.path.at(-1) ?? timeline.initial.at(-1)?.path.at(-1);
      const motion=letteringHand(lettering,sweeps,time,previous && toScreen(previous),
        timeline.exit ? {x:drawWidth+96,y:height+65} : undefined,timeline.duration);
      if (motion) drawHand(ctx,motion.point.x,motion.point.y,hand.model,hand.art,{tangent:motion.tangent,lift:motion.lift});
      return;
    }
    if (!marks.length) return;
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
    } else if (last && timeline.exit && !sweeps) {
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
      drawHand(ctx, x, y + shift, hand.model, hand.art, { tangent, lift });
    }
  }
  return { draw: (ctx: CanvasRenderingContext2D, time: number, hand?: BoardHand) =>
    withBoardPalette(ctx, style, () => draw(ctx, time, hand)) };
}

export function finishedBoard(image: HTMLImageElement | HTMLCanvasElement, timeline: BoardTimeline, width: number, height: number, style?: string, camera: WhiteboardCamera = "static", progress = 1, traceOnly = false, motionInset = false, lettering?:BoardLetteringArtwork) {
  const plate = layer(width, height);
  withWhiteboardCamera(plate, camera, progress, () =>
    createBoardRenderer(image, timeline, width, height, style, false, traceOnly, motionInset, lettering).draw(plate, timeline.duration), motionInset);
  return plate.canvas;
}

const slides = {
  board_pan: [-1, 0],
  slide_left: [-1, 0], slide_right: [1, 0], slide_up: [0, -1], slide_down: [0, 1],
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
    case "zoom_in_fade":
    case "zoom_out_fade": {
      const scale = effect === "zoom_in_fade" ? 1 + .2 * eased : 1 - .2 * eased;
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
  const intervals = (timeline.artworkSweeps ? [
    ...timeline.artworkSweeps.sweeps.map(sweep=>({...sweep,length:(sweep.right-sweep.left)*boardWidth,stroke:{phase:"outline"}})),
    ...(timeline.lettering?.sweeps ?? []).map(sweep=>({...sweep,length:100,stroke:{phase:"outline"}})),
  ].sort((a,b)=>a.end-b.end) : timeline.marks).filter(mark => mark.end - mark.start > .018 && mark.length > .2);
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
