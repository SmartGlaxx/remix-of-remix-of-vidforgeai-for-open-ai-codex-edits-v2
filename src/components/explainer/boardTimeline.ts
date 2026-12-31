import { cueTokens, findCue, type BoardCue, type NarrationWord } from "../../../supabase/functions/_shared/whiteboardCues";
import { boardWidth, boardHeight, pixelPoint, type BoardPoint, type BoardStroke } from "./boardGeometry";
import { whiteboardFps } from "./whiteboardTiming.mjs";
import type { WhiteboardSweepPlan } from "./boardSweeps";

export interface BoardMotion {
  stroke: BoardStroke;
  path: BoardPoint[];
  cost: number[];
  length: number;
}
export interface BoardMark extends BoardMotion {
  start: number;
  end: number;
  liftStart: number;
  from: BoardPoint;
}
export interface BoardTimeline {
  initial: BoardMotion[];
  marks: BoardMark[];
  duration: number;
  exit: boolean;
  lettering?: BoardLetteringTiming;
  compressed?: boolean;
  artworkSweeps?: WhiteboardSweepPlan;
}

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const distance = (a: BoardPoint, b: BoardPoint) => Math.hypot(b.x - a.x, b.y - a.y);
const angle = (a: BoardPoint, b: BoardPoint) => Math.atan2(b.y - a.y, b.x - a.x);

export function measureBoardStroke(stroke: BoardStroke): BoardMotion {
  const vertices = stroke.path ?? stroke.points.map(pixelPoint);
  const unique = vertices.filter((point, i) => !i || distance(point, vertices[i - 1]) > .001);
  const path = unique.flatMap((point, i) => {
    const before = unique[i - 1], size = before ? distance(before, point) : 0;
    if (size <= 6) return [point];
    const sample = (f: number) => ({ x: before.x + (point.x - before.x) * f, y: before.y + (point.y - before.y) * f });
    return [sample(2.8 / size), sample(1 - 2.8 / size), point];
  });
  if (path.length === 1) path.push({ x: path[0].x + .04, y: path[0].y });
  const headings = path.slice(1).map((p, i) => angle(path[i], p));
  const corner = (i: number) => {
    if (!i || i >= headings.length) return 0;
    const turn = headings[i] - headings[i - 1];
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
  };
  const cost = [0];
  let length = 0;
  for (let i = 1; i < path.length; i++) {
    const lengthHere = distance(path[i - 1], path[i]);
    length += lengthHere;
    // The corner penalty is local, even when a straight segment is very long.
    const slowdown = 1 + .85 * (corner(i - 1) + corner(i));
    cost.push(cost[i - 1] + lengthHere + Math.min(3, lengthHere) * (slowdown - 1));
  }
  return { stroke, path, cost, length };
}

export function boardPointAt(motion: BoardMotion, progress: number) {
  const { cost, path } = motion;
  const target = cost[cost.length - 1] * clamp(progress, 0, 1);
  let lo = 1, hi = cost.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cost[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  const a = path[lo - 1], b = path[lo];
  const f = (target - cost[lo - 1]) / (cost[lo] - cost[lo - 1]);
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, segment: lo, tangent: angle(a, b) };
}

function subtitleWords(srt: string): NarrationWord[] {
  const time = (stamp: string) => {
    const [hours, minutes, seconds] = stamp.replace(",", ".").split(":").map(Number);
    return hours * 3600 + minutes * 60 + seconds;
  };
  return srt.trim().split(/\r?\n\s*\r?\n/).flatMap(block => {
    const match = block.match(/(\d+:\d+:\d+[.,]\d+)\s+-->\s+(\d+:\d+:\d+[.,]\d+)[^\r\n]*\r?\n([\s\S]+)/);
    if (!match) return [];
    const start = time(match[1]), end = time(match[2]);
    return cueTokens(match[3]).map(word => ({ word, start, end }));
  });
}

export function boardCueWindows(cues: BoardCue[], words: NarrationWord[] = [], srt = "", scale = 1) {
  const source = words.length ? words : subtitleWords(srt);
  const tokens = source.flatMap(({ word, start, end }) => cueTokens(word).map(token => ({ token, start, end })));
  const spoken = tokens.map(word => word.token);
  let cursor = 0;
  return cues.map(cue => {
    const match = findCue(spoken, cue.phrase, cursor);
    if (!match) return;
    cursor = match.after;
    const start = tokens[match.first].start * scale, end = tokens[match.after - 1].end * scale;
    if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start) return { start, end };
  });
}

export type BoardLetteringSweep = { liftStart:number; start:number; end:number };
export type BoardLetteringTiming =
  | { initial:true; sweeps?:never }
  | { initial:false; sweeps:BoardLetteringSweep[] };

export function planBoardLettering(
  from: number, range: {from:number;to:number} | undefined, start: number, end: number, lineCount: number,
): BoardLetteringTiming | undefined {
  if (from < (range?.from ?? 0)) return {initial:true};
  if (from >= (range?.to ?? 1) || end <= start || lineCount < 1) return;
  const available = end-start;
  const duration = Math.min(1,available);
  const spare = available-duration;
  const hold = Math.min(.6,spare*.20);
  const approach = Math.min(.075,(spare-hold)*.20);
  const finish = end-hold;
  const sweepStart = Math.max(start,finish-duration);
  const slot = duration/lineCount;
  const returnTime = Math.min(.045,slot*.22);
  const sweeps = Array.from({length:lineCount},(_,index) => {
    const lineStart = sweepStart+index*slot;
    return {
      liftStart:index === 0 ? Math.max(start,sweepStart-approach) : lineStart-returnTime,
      start:lineStart,
      end:index === lineCount-1 ? finish : sweepStart+(index+1)*slot-returnTime,
    };
  });
  return {initial:false,sweeps};
}

interface TimelineOptions {
  duration: number;
  traceOnly?: boolean;
  openingHero?: boolean;
  speechDuration: number;
  speechStart?: number;
  transition?: number;
  drawingEnd?: number;
  range?: { from: number; to: number };
  cues?: BoardCue[];
  words?: NarrationWord[];
  srt?: string;
  timingScale?: number;
  lettering?: BoardLetteringTiming;
}

type Island = { x: number; y: number; motions: BoardMotion[] };

function boardIslands(strokes: BoardStroke[]) {
  const groups = new Map<number, BoardMotion[]>();
  for (const stroke of strokes) {
    if (!stroke.points.length && !stroke.path?.length) continue;
    const id = stroke.frame ? -1 : stroke.component ?? stroke.points[0];
    const list = groups.get(id) ?? [];
    list.push(measureBoardStroke(stroke));
    groups.set(id, list);
  }
  return [...groups.values()].map(motions => {
    const points = motions.filter(motion => motion.stroke.phase !== "fill").flatMap(motion => motion.path);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const { x, y } of points.length ? points : motions[0].path) {
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    return { x: (left + right) / 2, y: (top + bottom) / 2, motions };
  });
}

const readingOrder = (a: Island, b: Island) => (a.x + a.y * .65) - (b.x + b.y * .65);

// Preferred pacing in the sampled board's coordinate space. The frame cadence
// is a preference for short marks, not a minimum when narration is tight.
const preferredMarkSeconds = 2 / whiteboardFps;
const drawingPixelsPerSecond = 70;

function boardPartition(islands: Island[], range?: TimelineOptions["range"], traceOnly = false) {
  const strictRange = range && traceOnly;
  // Shared illustrations span multiple worker clips. Cut only between whole
  // objects and derive the same partition even when each clip renders alone.
  if (range) islands.sort((a, b) => a.x - b.x || a.y - b.y);
  const from = Math.ceil((range?.from ?? 0) * islands.length);
  const to = Math.ceil((range?.to ?? 1) * islands.length);
  // A concept owns a horizontal part of the art, even if it has many more
  // connected islands than the next concept. Lettering has explicit ownership.
  const position = (island: Island) => island.motions[0].stroke.boardBeat ?? island.x / boardWidth;
  const initial = (strictRange ? islands.filter(island => position(island) < range.from) : islands.slice(0, from))
    .sort(readingOrder).flatMap(island => island.motions);
  const drawing = (strictRange ? islands.filter(island => position(island) >= range.from && position(island) < range.to) : islands.slice(from, to))
    .sort((a, b) => Number(!!a.motions[0].stroke.frame) - Number(!!b.motions[0].stroke.frame) || readingOrder(a, b));
  return { initial, drawing };
}

function addOpeningHero(initial: BoardMotion[], drawing: Island[], openingHero?: boolean) {
  // A planned whiteboard hook can already show its hero illustration at
  // frame one. All other objects keep their authored reveal.
  if (openingHero && drawing.length) {
    const subject = drawing.reduce((largest, item) =>
      item.motions.reduce((sum, motion)=>sum+motion.length,0) > largest.motions.reduce((sum,motion)=>sum+motion.length,0) ? item : largest);
    drawing.splice(drawing.indexOf(subject),1);
    initial.push(...subject.motions);
  }
}

export function planBoard(strokes: BoardStroke[], options: TimelineOptions): BoardTimeline {
  const { duration, speechDuration, speechStart, range, cues = [], words, srt, timingScale } = options;
  const transition = options.transition ?? 0;
  const letteringStart = options.lettering?.sweeps?.[0]?.liftStart;
  const drawingEnd = clamp(Math.min(letteringStart ?? duration, options.drawingEnd ?? duration), transition, duration);
  const drawingStart = clamp(speechStart ?? transition, transition, drawingEnd);
  const islands = boardIslands(strokes);
  const { initial, drawing } = boardPartition(islands, range, options.traceOnly);
  addOpeningHero(initial, drawing, options.openingHero);
  const spokenEnd = (speechStart ?? 0) + speechDuration;
  const speechEnd = clamp(spokenEnd, drawingStart, drawingEnd);
  const windows = boardCueWindows(cues, words, srt, timingScale).map(window => {
    if (!window) return;
    const start = window.start + (speechStart ?? 0), end = window.end + (speechStart ?? 0);
    const limit = speechStart === undefined ? drawingEnd : speechEnd;
    if (start < limit && end > drawingStart) return { start: Math.max(drawingStart, start), end: Math.min(limit, end) };
  });
  const fallbackEnd = speechStart === undefined
    ? Math.min(drawingEnd, Math.max(transition, Math.min(duration * .85, speechDuration)))
    : speechEnd;
  const nearest = (island: Island) => {
    if (island.motions[0].stroke.boardBeat !== undefined) return Math.max(0, cues.length - 1);
    let best = 0, minimum = Infinity;
    cues.forEach(({ focus: [x, y] }, i) => {
      const fx = range ? range.from + x * (range.to - range.from) : x;
      const d = Math.hypot(island.x / boardWidth - fx, island.y / boardHeight - y);
      if (d < minimum) { best = i; minimum = d; }
    });
    return best;
  };
  const anchors = Array.from({ length: Math.max(1, cues.length) }, () => [] as BoardMotion[]);
  for (const island of drawing) anchors[nearest(island)].push(...island.motions);
  const groups = anchors.flatMap((motions, i) => motions.length ? [{ motions, window: windows[i] }] : []);
  // Consecutive cues in a single SRT block share its envelope. Serialize the
  // objects inside that envelope instead of drawing them simultaneously.
  const batches: { motions: BoardMotion[]; start: number; end: number }[] = [];
  let pending: BoardMotion[] = [];
  for (const group of groups) {
    if (!group.window) { pending.push(...group.motions); continue; }
    const last = batches[batches.length - 1];
    const { start, end } = group.window;
    if (last && start < last.end) {
      last.motions.push(...pending, ...group.motions);
      last.end = Math.max(last.end, end);
    } else {
      const gap = start - (last?.end ?? drawingStart);
      if (pending.length && gap >= .04) batches.push({ motions: pending, start: start - gap, end: start });
      batches.push({ motions: pending.length && gap < .04 ? [...pending, ...group.motions] : group.motions, start, end });
    }
    pending = [];
  }
  if (pending.length) {
    const last = batches[batches.length - 1];
    const start = last?.end ?? drawingStart;
    if (last && fallbackEnd - start < .04) last.motions.push(...pending);
    else batches.push({ motions: pending, start, end: Math.max(start, fallbackEnd) });
  }

  if (speechStart !== undefined && batches.length) {
    batches[0].start = drawingStart;
    batches[batches.length - 1].end = speechEnd;
    // Keep a brief rest between concepts. Spread drawing into longer gaps instead
    // of parking the hand in place for the middle of a spoken statement.
    for (let i = 1; i < batches.length; i++) {
      const previous = batches[i - 1], next = batches[i];
      const gap = next.start - previous.end;
      if (gap <= .32) continue;
      const extra = (gap - .32) / 2;
      previous.end += extra;
      next.start -= extra;
    }
  }

  const marks: BoardMark[] = [];
  const firstPoint = batches[0]?.motions[0]?.path[0];
  const entry = speechStart !== undefined && firstPoint
    ? { x: firstPoint.x + 14, y: firstPoint.y + 10 }
    : { x: boardWidth + 25, y: boardHeight + 15 };
  let pen = initial[initial.length - 1]?.path.at(-1) ?? entry;
  let compressed = false;
  for (const batch of batches) {
    const span = batch.end - batch.start;
    const minimumMark = speechStart === undefined && options.traceOnly
      ? Math.min(preferredMarkSeconds, span / batch.motions.length) : 0;
    const spare = Math.max(0, span - batch.motions.length * minimumMark);
    const approach = speechStart !== undefined && !marks.length ? Math.min(.12, spare * .12) : 0;
    const measures = batch.motions.map((motion, i) => {
      const from = pen;
      const gap = distance(pen, motion.path[0]);
      pen = motion.path[motion.path.length - 1];
      const pathCost = Math.max(1.8, motion.cost[motion.cost.length - 1]);
      return { motion, from, lift: (approach && !i) || gap <= .8 ? 0 : clamp(gap * .23, 2, 24),
        ink: speechStart === undefined ? pathCost : Math.max(preferredMarkSeconds, pathCost / drawingPixelsPerSecond) };
    });
    const ink = measures.reduce((sum, measure) => sum + measure.ink, 0);
    const travel = measures.reduce((sum, measure) => sum + measure.lift, 0);
    const travelTime = travel ? Math.min((spare - approach) * .23, travel * .018) : 0;
    const availableInk = spare - approach - travelTime;
    // Keep every path in order. A dense batch may complete several marks
    // between captured frames, while a sparse one holds at its natural finish.
    const inkTime = speechStart === undefined ? availableInk : Math.min(ink, availableInk);
    if (speechStart !== undefined && inkTime < ink - 1e-9) compressed = true;
    const finish = inkTime === availableInk ? batch.end : batch.start + approach + travelTime + inkTime;
    let start = batch.start;
    measures.forEach(({ motion, from, lift, ink: weight }, i) => {
      const touch = Math.min(finish, start + (i ? 0 : approach) + (travel ? travelTime * lift / travel : 0));
      const end = i === measures.length - 1 ? finish : Math.min(finish, touch + minimumMark + inkTime * weight / ink);
      marks.push({ ...motion, from, liftStart: start, start: touch, end });
      start = end;
    });
  }
  return { initial, marks, duration, exit: (range?.to ?? 1) === 1, ...(compressed ? { compressed } : {}),
    ...(options.lettering ? { lettering: options.lettering } : {}) };
}

export function penArc(from: BoardPoint, to: BoardPoint, progress: number) {
  const t = progress * progress * (3 - 2 * progress), n = 1 - t;
  const arch = clamp(distance(from, to) * .22, 1.2, 14);
  // Cubic Bézier with both control points above the direct path.
  return { x: n ** 3 * from.x + 3 * n ** 2 * t * (.7 * from.x + .3 * to.x) +
    3 * n * t ** 2 * (.3 * from.x + .7 * to.x) + t ** 3 * to.x,
  y: n * from.y + t * to.y - 3 * n * t * arch };
}
