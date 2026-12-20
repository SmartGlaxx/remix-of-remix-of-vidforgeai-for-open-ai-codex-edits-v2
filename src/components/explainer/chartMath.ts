export const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
export const smoothChart = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

export type ChartPoint = { x: number; y: number };
export type ChartCurve = { from: ChartPoint; c1: ChartPoint; c2: ChartPoint; to: ChartPoint };

// Monotone cubic Hermite tangents converted to Canvas cubic control points.
// At a peak, trough or flat interval the local tangent is zero.
export function monotoneCurves(points: ChartPoint[]): ChartCurve[] {
  if (points.length < 2) return [];
  const widths = points.slice(1).map((point, i) => point.x - points[i].x);
  const slopes = widths.map((width, i) => width > 0 ? (points[i + 1].y - points[i].y) / width : 0);
  const tangent = points.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === slopes.length) return slopes[i - 1];
    const left = slopes[i - 1], right = slopes[i];
    if (left * right <= 0) return 0;
    const a = 2 * widths[i] + widths[i - 1], b = widths[i] + 2 * widths[i - 1];
    return (a + b) / (a / left + b / right);
  });
  return slopes.map((slope, i) => {
    const from = points[i], to = points[i + 1], third = widths[i] / 3;
    let a = tangent[i], b = tangent[i + 1];
    const ratio = slope ? Math.hypot(a / slope, b / slope) : Infinity;
    if (ratio > 3) { a *= 3 / ratio; b *= 3 / ratio; }
    return { from, to, c1: { x: from.x + third, y: from.y + a * third },
      c2: { x: to.x - third, y: to.y - b * third } };
  });
}

export function curvePoint({ from, c1, c2, to }: ChartCurve, t: number): ChartPoint {
  const n = 1 - t;
  return { x: n ** 3 * from.x + 3 * n * n * t * c1.x + 3 * n * t * t * c2.x + t ** 3 * to.x,
    y: n ** 3 * from.y + 3 * n * n * t * c1.y + 3 * n * t * t * c2.y + t ** 3 * to.y };
}

export function measureChartLine(curves: ChartCurve[]) {
  let previous = curves[0]?.from, length = 0;
  const samples = previous ? [{ x: previous.x, length: 0 }] : [];
  const nodes = [0];
  for (const curve of curves) {
    for (let i = 1; i <= 48; i++) {
      const point = curvePoint(curve, i / 48);
      length += Math.hypot(point.x - previous!.x, point.y - previous!.y);
      samples.push({ x: point.x, length });
      previous = point;
    }
    nodes.push(length);
  }
  function tipX(progress: number) {
    if (samples.length < 2) return samples[0]?.x ?? 0;
    const target = clamp01(progress) * length;
    let lo = 1, hi = samples.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].length < target) lo = mid + 1; else hi = mid;
    }
    const a = samples[lo - 1], b = samples[lo];
    return a.x + (b.x - a.x) * (target - a.length) / (b.length - a.length || 1);
  }
  return { length, nodes, tipX };
}

export function chartScale(values: number[], top: number, bottom: number) {
  const low = Math.min(0, ...values), high = Math.max(0, ...values);
  const span = high - low || 1;
  const power = 10 ** Math.floor(Math.log10(span / 4));
  const candidates = [1, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].flatMap(base => [power / 10, power, power * 10].map(multiplier => base * multiplier));
  const options = candidates.map(step => {
    const first = Math.floor(low / step), last = Math.ceil((high || (low === 0 ? 1 : 0)) / step);
    const intervals = last - first;
    const padding = Math.max(0, (intervals * step - span) / span);
    return { step, first, last, rank: (intervals === 4 || intervals === 5 ? 0 : 2 + Math.abs(intervals - 4)) + padding };
  }).sort((a, b) => a.rank - b.rank);
  const { step, first, last } = options[0];
  const min = first * step, max = last * step;
  const ticks = Array.from({ length: last - first + 1 }, (_, i) => Number(((i + first) * step).toPrecision(12)));
  const y = (value: number) => bottom - clamp01((value - min) / (max - min || 1)) * (bottom - top);
  return { min, max, ticks, y, zero: y(0) };
}

export function barGeometry(scale: ReturnType<typeof chartScale>, value: number, progress: number) {
  const end = scale.y(value * clamp01(progress));
  return { top: Math.min(scale.zero, end), height: Math.abs(scale.zero - end), negative: value < 0, end };
}

export function barWindows(count: number, seconds: number) {
  const span = Math.max(0, seconds), stagger = Math.min(.06, span * .55 / Math.max(1, count - 1));
  const run = span - stagger * Math.max(0, count - 1);
  return Array.from({ length: count }, (_, i) => ({ start: i * stagger, end: i === count - 1 ? span : i * stagger + run }));
}

export function barGrowth(value: number) {
  const t = clamp01(value);
  // Critically damped spring with a normalized finish at the cue boundary.
  return (1 - (1 + 7 * t) * Math.exp(-7 * t)) / (1 - 8 * Math.exp(-7));
}

// One hub in the middle and the other nodes evenly round an ellipse, so every
// label has room and links never cross the hub.
export function networkLayout(count: number, hub: number): ChartPoint[] {
  const others = Math.max(1, count - 1);
  let ring = 0;
  return Array.from({ length: count }, (_, i) => {
    if (i === hub) return { x: 640, y: 372 };
    const angle = -Math.PI / 2 + (ring++ + (others % 2 ? 0 : .5)) * 2 * Math.PI / others;
    return { x: 640 + 430 * Math.cos(angle), y: 372 + 168 * Math.sin(angle) };
  });
}

// Whole dots per category that always add up to the grid, by largest remainder.
export function dotShares(values: number[], dots = 100) {
  const clean = values.map(value => Math.max(0, value));
  const total = clean.reduce((sum, value) => sum + value, 0);
  if (!total) return clean.map(() => 0);
  const exact = clean.map(value => value / total * dots);
  const counts = exact.map(Math.floor);
  let left = dots - counts.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, i) => ({ i, rest: value - Math.floor(value) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left-- <= 0) break;
    counts[i]++;
  }
  return counts;
}
