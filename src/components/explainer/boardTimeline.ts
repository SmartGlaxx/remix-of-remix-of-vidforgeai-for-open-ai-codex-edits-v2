import { cueTokens, findCue, type BoardCue, type NarrationWord } from "../../../supabase/functions/_shared/whiteboardCues";
import { boardWidth, boardHeight, pixelPoint, type BoardPoint, type BoardStroke } from "./boardGeometry";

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

interface TimelineOptions {
  duration: number;
  speechDuration: number;
  transition?: number;
  range?: { from: number; to: number };
  cues?: BoardCue[];
  words?: NarrationWord[];
  srt?: string;
  timingScale?: number;
}

type Island = { x: number; y: number; motions: BoardMotion[] };

function boardIslands(strokes: BoardStroke[]) {
  const groups = new Map<number, BoardMotion[]>();
  for (const stroke of strokes) {
    if (!stroke.points.length && !stroke.path?.length) continue;
    const id = stroke.component ?? stroke.points[0];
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

export function planBoard(strokes: BoardStroke[], options: TimelineOptions): BoardTimeline {
  const { duration, speechDuration, range, cues = [], words, srt, timingScale } = options;
  const transition = options.transition ?? 0;
  const islands = boardIslands(strokes);
  // Shared illustrations span multiple worker clips. Cut only between whole
  // objects and derive the same partition even when each clip renders alone.
  if (range) islands.sort((a, b) => a.x - b.x || a.y - b.y);
  const from = Math.ceil((range?.from ?? 0) * islands.length);
  const to = Math.ceil((range?.to ?? 1) * islands.length);
  const initial = islands.slice(0, from).sort(readingOrder).flatMap(island => island.motions);
  const drawing = islands.slice(from, to).sort(readingOrder);
  const windows = boardCueWindows(cues, words, srt, timingScale).map(window =>
    window && window.start < duration && window.end > transition ? window : undefined);
  const fallbackEnd = Math.min(duration, Math.max(transition, Math.min(duration * .85, speechDuration)));
  const nearest = (island: Island) => {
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
    const start = clamp(group.window.start, transition, duration), end = clamp(group.window.end, start, duration);
    if (last && start < last.end) {
      last.motions.push(...pending, ...group.motions);
      last.end = Math.max(last.end, end);
    } else {
      const gap = start - (last?.end ?? transition);
      if (pending.length && gap >= .04) batches.push({ motions: pending, start: start - gap, end: start });
      batches.push({ motions: pending.length && gap < .04 ? [...pending, ...group.motions] : group.motions, start, end });
    }
    pending = [];
  }
  if (pending.length) {
    const last = batches[batches.length - 1];
    const start = last?.end ?? transition;
    if (last && fallbackEnd - start < .04) last.motions.push(...pending);
    else batches.push({ motions: pending, start, end: Math.max(start, fallbackEnd) });
  }

  const marks: BoardMark[] = [];
  let pen = initial[initial.length - 1]?.path.at(-1) ?? { x: boardWidth + 25, y: boardHeight + 15 };
  for (const batch of batches) {
    const measures = batch.motions.map(motion => {
      const from = pen;
      const gap = distance(pen, motion.path[0]);
      pen = motion.path[motion.path.length - 1];
      return { motion, from, lift: gap > .8 ? clamp(gap * .23, 2, 24) : 0,
        ink: Math.max(1.8, motion.cost[motion.cost.length - 1]) };
    });
    const span = batch.end - batch.start;
    const ink = measures.reduce((sum, measure) => sum + measure.ink, 0);
    const travel = measures.reduce((sum, measure) => sum + measure.lift, 0);
    const travelTime = travel ? Math.min(span * .23, travel * .018) : 0;
    let start = batch.start;
    measures.forEach(({ motion, from, lift, ink: weight }, i) => {
      const touch = start + (travel ? travelTime * lift / travel : 0);
      const end = i === measures.length - 1 ? batch.end : touch + (span - travelTime) * weight / ink;
      marks.push({ ...motion, from, liftStart: start, start: touch, end });
      start = end;
    });
  }
  return { initial, marks, duration, exit: (range?.to ?? 1) === 1 };
}

export function penArc(from: BoardPoint, to: BoardPoint, progress: number) {
  const t = progress * progress * (3 - 2 * progress), n = 1 - t;
  const arch = clamp(distance(from, to) * .22, 1.2, 14);
  // Cubic Bézier with both control points above the direct path.
  return { x: n ** 3 * from.x + 3 * n ** 2 * t * (.7 * from.x + .3 * to.x) +
    3 * n * t ** 2 * (.3 * from.x + .7 * to.x) + t ** 3 * to.x,
  y: n * from.y + t * to.y - 3 * n * t * arch };
}
