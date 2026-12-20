import { barGeometry, barGrowth, barWindows, chartScale, clamp01, dotShares, measureChartLine, monotoneCurves, networkLayout, smoothChart,
  type ChartCurve } from "./chartMath";
import type { dataFrame } from "./dataCue";

export interface Chart {
  title: string;
  type: "bar" | "line" | "comparison" | "metric_counter" | "donut" | "network" | "flow" | "dots";
  series: { label: string; value: number }[];
  highlight_metric?: string;
  focal_index?: number;
  unit?: string;
  cue_phrase: string;
}

type ChartFrame = ReturnType<typeof dataFrame>;
// "classic" keeps videos made before the animation looks matching their saved
// clips; "dark" is the near-black canvas with the flat colours of a mathematics explainer.
const themes = {
  classic: { slate: "#121921", glow: "#1a2630", ink: "#f5f3ed", muted: "#b6c2c5", grid: "#303b43", zero: "#829496",
    caution: "#f2a081", badge: "#28363e", trackFill: "#b6c2c513", serifTitle: false,
    accents: ["#76d9bd", "#83bcf1", "#eac482", "#cbaaed", "#f0a88b", "#97cca1", "#d299c2", "#a6b3ef"] },
  dark: { slate: "#0c0c0e", glow: "#17181d", ink: "#f4f4f0", muted: "#a9adb3", grid: "#2b2d33", zero: "#8a8f98",
    caution: "#fc6255", badge: "#24262c", trackFill: "#a9adb313", serifTitle: true,
    accents: ["#58c4dd", "#f4d345", "#83c167", "#ff8a65", "#5cd0b3", "#b189d6", "#f0ac5f", "#e0789a"] },
};
export type ChartTheme = keyof typeof themes;
let { slate, glow, ink, muted, grid, zero, caution, badge, trackFill, serifTitle, accents } = themes.classic;
// Drawing is synchronous, so each picture sets the theme it is drawn in first.
function useTheme(theme: ChartTheme) {
  ({ slate, glow, ink, muted, grid, zero, caution, badge, trackFill, serifTitle, accents } = themes[theme]);
}
const serif = "Georgia, 'Times New Roman', serif";
const plot = { left: 135, right: 1190, top: 220, bottom: 546 };
const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 15 });
const ticks = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 4 });
const shareLabel = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, signDisplay: "exceptZero" });
const mono = "ui-monospace, Consolas, monospace";

function amount(n: number, unit: string, abbr = false) {
  const absolute = (abbr ? Math.abs(n) >= 1000 ? compact : ticks : numbers).format(Math.abs(n))
    .replace(/([KMBT])$/, suffix => suffix.toLowerCase());
  const sign = n < 0 ? "−" : "";
  return /^[\p{Sc}]$/u.test(unit) ? sign + unit + absolute : sign + absolute + unit;
}

function editorialCanvas(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = slate;
  ctx.fillRect(0, 0, 1280, 720);
  const light = ctx.createRadialGradient?.(630, 310, 140, 630, 310, 725);
  if (light) {
    light.addColorStop(0, glow);
    light.addColorStop(1, slate);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 1280, 720);
  }
}

function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, options: {
  color?: string; size?: number; width?: number; align?: CanvasTextAlign; numeric?: boolean; bold?: boolean; title?: boolean;
} = {}) {
  const { color = ink, size = 24, width = 1100, align = "left", numeric, bold, title } = options;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.font = `${bold ? "700 " : ""}${size}px ${numeric ? mono : title ? serif : "system-ui, sans-serif"}`;
  ctx.fillText(value, x, y, width);
}

const numberWidth = (value: string, size: number) => [...value].length * size * .605;
function drawMetricCounter(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, progress: number) {
  const fit = Math.min(size, 1080 / Math.max(1, value.length) / .605);
  if (progress >= 1) {
    text(ctx, value, x, y, { size: fit, numeric: true, bold: true });
    return;
  }
  const cell = fit * .605;
  const pitch = fit * 1.06;
  const total = [...value].filter(slot => /^\d$/.test(slot)).length;
  let digit = 0;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 2, y - fit * .83, numberWidth(value, fit) + 4, fit * 1.01);
  ctx.clip();
  for (const [index, slot] of [...value].entries()) {
    const center = x + (index + .5) * cell;
    if (!/^\d$/.test(slot)) {
      text(ctx, slot, center, y, { size: fit, numeric: true, align: "center", bold: true });
      continue;
    }
    const last = digit === total - 1;
    const settle = 1 - (total - 1 - digit) * Math.min(.045, .32 / Math.max(1, total - 1));
    const t = clamp01(progress / settle);
    digit++;
    const turn = (last ? 20 : 10) + Number(slot);
    const ease = (1 - 2 ** (-10 * t)) / (1 - 2 ** -10);
    const position = turn * ease, whole = Math.floor(position + 1e-9), fraction = Math.max(0, position - whole);
    const spring = last && t > .86 ? Math.sin((t - .86) / .14 * Math.PI * 2) * .02 * pitch : 0;
    for (const offset of t === 1 ? [0] : [-1, 0, 1]) {
      const shown = ((whole + offset) % 10 + 10) % 10;
      text(ctx, String(shown), center, y + (offset - fraction) * pitch - spring,
        { size: fit, numeric: true, align: "center", bold: true });
    }
  }
  ctx.restore();
}

function strokeLine(ctx: CanvasRenderingContext2D, x: number, y: number, endX: number, endY: number, color: string, width: number) {
  ctx.strokeStyle = color; ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(endX, endY); ctx.stroke();
}

function pill(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, accent: string) {
  const width = Math.min(390, Math.max(96, numberWidth(value, 18) + 28));
  const left = Math.min(1210 - width, Math.max(74, x - width / 2));
  ctx.save();
  ctx.shadowColor = "#0009";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = badge;
  ctx.beginPath(); ctx.roundRect(left, y - 32, width, 40, 13); ctx.fill();
  ctx.restore();
  text(ctx, value, left + width / 2, y - 6, { size: 18, width: width - 22, color: accent, numeric: true, bold: true, align: "center" });
}

function focalPoint(chart: Chart) {
  if (Number.isInteger(chart.focal_index) && chart.focal_index! >= 0 && chart.focal_index! < chart.series.length) return chart.focal_index;
  if (!chart.highlight_metric) return undefined;
  const explicit = chart.series.findIndex(({ label }) => chart.highlight_metric?.toLowerCase().includes(label.toLowerCase()));
  if (explicit >= 0) return explicit;
  return chart.series.reduce((best, point, i) => point.value > chart.series[best].value ? i : best, 0);
}

function annotation(chart: Chart, index: number) {
  const value = chart.series[index].value, prior = chart.series[index - 1]?.value;
  const delta = prior ? (value - prior) / Math.abs(prior) * 100 : undefined;
  const summary = delta !== undefined && Number.isFinite(delta) ? percent.format(delta) + "% vs prior" : "";
  const note = chart.highlight_metric;
  const detail = note?.includes("%") ? note : [summary, note].filter(Boolean).join("  ·  ");
  const metric = amount(value, chart.unit ?? "");
  return detail ? metric + "  ·  " + detail : metric;
}

function pin(ctx: CanvasRenderingContext2D, chart: Chart, index: number, x: number, y: number, accent: string) {
  ctx.save();
  ctx.setLineDash([4, 6]);
  strokeLine(ctx, x, plot.bottom, x, y, "#abb9bb", 1.4);
  ctx.restore();
  ctx.fillStyle = accent;
  ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
  pill(ctx, annotation(chart, index), x, Math.max(185, y - 18), accent);
}

function axes(ctx: CanvasRenderingContext2D, chart: Chart, scale: ReturnType<typeof chartScale>, positions: number[]) {
  for (const tick of scale.ticks) {
    const y = scale.y(tick);
    strokeLine(ctx, plot.left, y, plot.right, y, grid, 1);
    text(ctx, amount(tick, chart.unit ?? "", true), plot.left - 15, y + 5,
      { numeric: true, align: "right", size: 18, color: muted, width: 96 });
  }
  strokeLine(ctx, plot.left, scale.zero, plot.right, scale.zero, zero, 1.6);
  const labelWidth = (plot.right - plot.left) / chart.series.length - 10;
  chart.series.forEach(({ label }, i) => text(ctx, label, positions[i], plot.bottom + 34,
    { align: "center", size: 21, color: muted, width: Math.min(220, labelWidth) }));
}

function drawBarChart(ctx: CanvasRenderingContext2D, chart: Chart, frame: ChartFrame, accent: string) {
  const scale = chartScale(chart.series.map(point => point.value), plot.top, plot.bottom);
  const step = (plot.right - plot.left) / chart.series.length, width = Math.min(96, step * .52);
  const positions = chart.series.map((_, i) => plot.left + (i + .5) * step);
  const windows = barWindows(chart.series.length, frame.seconds);
  const focus = focalPoint(chart);
  axes(ctx, chart, scale, positions);
  chart.series.forEach(({ value }, i) => {
    const x = positions[i];
    const track = barGeometry(scale, value < 0 ? scale.min : scale.max, 1);
    const slot = value === 0 && !track.height ? barGeometry(scale, scale.min, 1) : track;
    if (slot.height) {
      ctx.fillStyle = trackFill;
      ctx.beginPath(); ctx.roundRect(x - width / 2, slot.top, width, slot.height, 8); ctx.fill();
    }
    const { start, end } = windows[i];
    const t = frame.progress === 1 ? 1 : clamp01((frame.elapsed - start) / (end - start || 1));
    const bar = barGeometry(scale, value, barGrowth(t));
    const color = bar.negative ? caution : accent;
    if (bar.height > 0) {
      ctx.fillStyle = color;
      const cap = Math.min(10, bar.height / 2, width / 2);
      ctx.beginPath(); ctx.roundRect(x - width / 2, bar.top, width, bar.height,
        bar.negative ? [0, 0, cap, cap] : [cap, cap, 0, 0]); ctx.fill();
    }
    if (value === 0 && t > 0) strokeLine(ctx, x - width / 2, scale.zero, x + width / 2, scale.zero, accent, 2);
    if (t === 1 && (frame.progress !== 1 || i !== focus)) text(ctx, amount(value, chart.unit ?? ""), x,
      bar.negative ? Math.min(plot.bottom - 8, bar.end + 23) : bar.end - 13, {
        align: "center", size: 21, width: step - 6, numeric: true, bold: true,
      });
    if (frame.progress === 1 && i === focus) pin(ctx, chart, i, x, bar.end, color);
  });
  strokeLine(ctx, plot.left, scale.zero, plot.right, scale.zero, zero, 1.35);
}

function linePath(ctx: CanvasRenderingContext2D, curves: ChartCurve[]) {
  ctx.moveTo(curves[0].from.x, curves[0].from.y);
  for (const { c1, c2, to } of curves) ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, to.x, to.y);
}

const lineGeometry = new WeakMap<Chart, {
  scale: ReturnType<typeof chartScale>; points: { x: number; y: number }[];
  curves: ChartCurve[]; path: ReturnType<typeof measureChartLine>;
}>();

function drawLineChart(ctx: CanvasRenderingContext2D, chart: Chart, frame: ChartFrame, accent: string) {
  let geometry = lineGeometry.get(chart);
  if (!geometry) {
    const scale = chartScale(chart.series.map(point => point.value), plot.top, plot.bottom);
    const step = (plot.right - plot.left) / chart.series.length;
    const points = chart.series.map(({ value }, i) => ({ x: plot.left + (i + .5) * step, y: scale.y(value) }));
    const curves = monotoneCurves(points);
    geometry = { scale, points, curves, path: measureChartLine(curves) };
    lineGeometry.set(chart, geometry);
  }
  const { scale, points, curves, path } = geometry;
  axes(ctx, chart, scale, points.map(point => point.x));
  if (frame.progress <= 0) return;
  // Let the last node's beacon settle inside the cue, before the static hold.
  const traceSeconds = frame.seconds - Math.min(.28, frame.seconds * .24);
  const reveal = frame.progress === 1 ? 1 : clamp01(frame.elapsed / traceSeconds);
  if (curves.length) {
    const tip = path.tipX(reveal);
    const baseline = clamp01((scale.zero - plot.top) / (plot.bottom - plot.top));
    const shade = ctx.createLinearGradient(0, plot.top, 0, plot.bottom);
    shade.addColorStop(0, baseline === 0 ? accent + "00" : accent + "40");
    if (baseline > 0 && baseline < 1) shade.addColorStop(baseline, accent + "00");
    shade.addColorStop(1, baseline === 1 ? accent + "00" : accent + "40");
    ctx.save();
    ctx.beginPath(); ctx.rect(plot.left, plot.top, Math.max(0, tip - plot.left), plot.bottom - plot.top); ctx.clip();
    ctx.beginPath(); linePath(ctx, curves);
    ctx.lineTo(points[points.length - 1].x, scale.zero); ctx.lineTo(points[0].x, scale.zero); ctx.closePath();
    ctx.fillStyle = shade; ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = accent; ctx.lineWidth = 4; ctx.lineJoin = "round";
    if (reveal < 1) {
      ctx.setLineDash([path.length, path.length]);
      ctx.lineDashOffset = path.length * (1 - reveal);
    }
    ctx.beginPath(); linePath(ctx, curves); ctx.stroke();
    ctx.restore();
  }
  const focus = focalPoint(chart);
  points.forEach(({ x, y }, i) => {
    const arrival = (path.nodes[i] ?? 0) / (path.length || 1) * traceSeconds;
    if (frame.elapsed < arrival && frame.progress < 1) return;
    const ping = frame.elapsed - arrival, pingDuration = Math.min(.28, frame.effectEnd - arrival);
    ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
    if (ping >= 0 && ping < pingDuration && frame.elapsed < frame.effectEnd) {
      ctx.strokeStyle = accent + Math.round(110 * (1 - ping / pingDuration)).toString(16).padStart(2, "0");
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 5 + 19 * smoothChart(ping / pingDuration), 0, Math.PI * 2); ctx.stroke();
    }
    if (i === focus && frame.progress === 1) pin(ctx, chart, i, x, y, accent);
  });
}

function drawComparison(ctx: CanvasRenderingContext2D, chart: Chart, frame: ChartFrame, accent: string) {
  const values = chart.series.map(point => point.value);
  const scale = chartScale(values, 445, 1060);
  // chartScale reverses y. Mirror its geometry into a horizontal value axis.
  const x = (value: number) => 1505 - scale.y(value);
  const baseline = x(0), row = 316 / chart.series.length;
  const windows = barWindows(chart.series.length, frame.seconds);
  chart.series.forEach(({ label, value }, i) => {
    const y = 237 + row * (i + .5);
    text(ctx, label, 65, y + 7, { size: 23, width: 340 });
    strokeLine(ctx, 445, y, 1060, y, grid, 24);
    const { start, end } = windows[i];
    const t = frame.progress === 1 ? 1 : clamp01((frame.elapsed - start) / (end - start || 1));
    const edge = x(value * barGrowth(t)), width = Math.abs(edge - baseline);
    if (width > 0) {
      ctx.fillStyle = value < 0 ? caution : accent;
      const cap = Math.min(9, width);
      ctx.beginPath(); ctx.roundRect(Math.min(edge, baseline), y - 12, width, 24,
        value < 0 ? [cap, 0, 0, cap] : [0, cap, cap, 0]); ctx.fill();
    }
    if (t === 1) text(ctx, amount(value, chart.unit ?? ""), 1210, y + 7,
      { size: 22, numeric: true, width: 136, align: "right" });
  });
  strokeLine(ctx, baseline, 231, baseline, 561, zero, 1.6);
  for (const tick of scale.ticks) text(ctx, amount(tick, chart.unit ?? "", true), x(tick), 590,
    { size: 16, numeric: true, color: muted, width: 96, align: "center" });
  const focus = focalPoint(chart);
  if (focus !== undefined && frame.progress === 1) pill(ctx, annotation(chart, focus), 977, 154, accent);
}

function drawDonut(ctx: CanvasRenderingContext2D, chart: Chart, frame: ChartFrame, variant: number) {
  const values = chart.series.map(point => Math.max(0, point.value));
  const total = values.reduce((sum, value) => sum + value, 0);
  const x = 640, y = 330, radius = 140, arcStart = -Math.PI / 2, full = Math.PI * 2;
  ctx.lineWidth = 36; ctx.strokeStyle = grid;
  ctx.beginPath(); ctx.arc(x, y, radius, 0, full); ctx.stroke();
  let angle = arcStart;
  const sweep = arcStart + frame.progress * full;
  chart.series.forEach(({ label, value }, i) => {
    const share = total ? values[i] / total : 0, end = angle + share * full;
    const color = accents[(variant + i) % accents.length];
    const gap = Math.min(.017, share * .7);
    if (sweep > angle + gap && end > angle + 2 * gap) {
      ctx.strokeStyle = color;
      ctx.beginPath(); ctx.arc(x, y, radius, angle + gap, Math.min(sweep, end - gap)); ctx.stroke();
    }
    angle = end;
    const col = i % 4, row = Math.floor(i / 4), tx = 85 + col * 296, ty = 530 + row * 74;
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(tx, ty - 13, 11, 11, 3); ctx.fill();
    text(ctx, label, tx + 22, ty, { size: 20, bold: true, width: 244 });
    if (frame.progress === 1) text(ctx, amount(value, chart.unit ?? "") + "  ·  " + shareLabel.format(share),
      tx + 22, ty + 27, { size: 17, width: 244, color: muted, numeric: true });
  });
  if (frame.progress > 0) {
    const value = amount(total, chart.unit ?? "");
    const size = Math.min(55, 230 / Math.max(1, value.length) / .605);
    drawMetricCounter(ctx, value, x - numberWidth(value, size) / 2, y + 12, size, frame.progress);
  }
}

// A share beside a value already given in percent would say the same thing twice.
const withShare = (chart: Chart, value: number, share: number) => amount(value, chart.unit ?? "") +
  (chart.unit?.trim() === "%" ? "" : "  ·  " + shareLabel.format(share));
const cueTime = (frame: ChartFrame) => frame.progress === 1 ? 1 : clamp01(frame.elapsed / (frame.seconds || 1));
const alpha = (color: string, opacity: number) => color + Math.round(255 * clamp01(opacity)).toString(16).padStart(2, "0");
function disc(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2); ctx.fill();
}

function legend(ctx: CanvasRenderingContext2D, chart: Chart, frame: ChartFrame, variant: number, top: number, shares: number[]) {
  chart.series.forEach(({ label, value }, i) => {
    const tx = 85 + i % 4 * 296, ty = top + Math.floor(i / 4) * 68;
    ctx.fillStyle = accents[(variant + i) % accents.length];
    ctx.beginPath(); ctx.roundRect(tx, ty - 13, 11, 11, 3); ctx.fill();
    text(ctx, label, tx + 22, ty, { size: 20, bold: true, width: 244 });
    if (frame.progress === 1) text(ctx, withShare(chart, value, shares[i]),
      tx + 22, ty + 27, { size: 17, width: 244, color: muted, numeric: true });
  });
}

// A hub lights up, links run out to each node, and signals keep travelling.
function drawNetwork(ctx: CanvasRenderingContext2D, chart: Chart, frame: ChartFrame, accent: string) {
  const values = chart.series.map(point => Math.max(0, point.value));
  const most = Math.max(...values) || 1;
  const focus = focalPoint(chart);
  const hub = Number.isInteger(chart.focal_index) && focus !== undefined ? focus : 0;
  const nodes = networkLayout(chart.series.length, hub);
  const radius = values.map((value, i) => Math.max(i === hub ? 34 : 0, 15 + 25 * Math.sqrt(value / most)));
  const centre = nodes[hub], time = cueTime(frame), spokes = Math.max(1, nodes.length - 1);
  const highlight = "#f4d345", hubColor = accent === highlight ? "#58c4dd" : highlight;
  let spoke = 0;
  const arrived = nodes.map((node, i) => {
    if (i === hub) return smoothChart(time / .15);
    const start = .12 + .58 * spoke++ / spokes, reach = smoothChart((time - start) / .26);
    const length = Math.hypot(node.x - centre.x, node.y - centre.y) || 1;
    const ux = (node.x - centre.x) / length, uy = (node.y - centre.y) / length;
    const from = radius[hub] + 4, to = length - radius[i] - 4;
    if (reach > 0) {
      strokeLine(ctx, centre.x + ux * from, centre.y + uy * from,
        centre.x + ux * (from + (to - from) * reach), centre.y + uy * (from + (to - from) * reach), alpha(accent, .55), 2.5);
    }
    if (reach === 1) for (let signal = 0; signal < 2; signal++) {
      const travel = (frame.elapsed * .45 + i * .37 + signal * .5) % 1;
      disc(ctx, centre.x + ux * (from + (to - from) * travel), centre.y + uy * (from + (to - from) * travel), 4,
        alpha(ink, Math.sin(travel * Math.PI)));
    }
    return smoothChart((time - start - .22) / .08);
  });
  nodes.forEach((node, i) => {
    const shown = arrived[i];
    if (shown <= 0) return;
    const color = i === hub ? hubColor : accent, size = radius[i] * (.6 + .4 * shown);
    ctx.save();
    ctx.globalAlpha *= shown;
    disc(ctx, node.x, node.y, size + 9, alpha(color, .12));
    disc(ctx, node.x, node.y, size, alpha(color, .22));
    ctx.strokeStyle = color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(node.x, node.y, size, 0, Math.PI * 2); ctx.stroke();
    const above = i !== hub && node.y < centre.y - 1;
    const line = above ? node.y - radius[i] - 38 : node.y + radius[i] + 30;
    text(ctx, chart.series[i].label, node.x, line, { size: 21, bold: true, align: "center", width: 230 });
    text(ctx, amount(chart.series[i].value, chart.unit ?? ""), node.x, line + 24,
      { size: 18, numeric: true, align: "center", color: muted, width: 230 });
    ctx.restore();
  });
  if (chart.highlight_metric && frame.progress === 1) pill(ctx, chart.highlight_metric, 1090, 676, highlight);
}

// One total on the left streams out into its parts on the right.
function drawFlow(ctx: CanvasRenderingContext2D, chart: Chart, frame: ChartFrame, variant: number) {
  const values = chart.series.map(point => Math.max(0, point.value));
  const total = values.reduce((sum, value) => sum + value, 0) || 1;
  const left = 190, right = 860, height = 300, gap = 16, top = 372 - height / 2;
  const time = cueTime(frame), count = values.length;
  let source = top, target = 372 - (height + gap * (count - 1)) / 2, labelFloor = 0;
  ctx.fillStyle = ink;
  ctx.beginPath(); ctx.roundRect(left - 24, top, 24, height, 6); ctx.fill();
  text(ctx, amount(total, chart.unit ?? ""), left - 12, top - 20, { size: 26, numeric: true, bold: true, align: "center", width: 220 });
  chart.series.forEach(({ label, value }, i) => {
    const size = Math.max(3, height * values[i] / total);
    const s0 = source, s1 = source + height * values[i] / total, t0 = target, t1 = target + size;
    source = s1; target = t1 + gap;
    const color = accents[(variant + i) % accents.length];
    const reach = smoothChart((time - .5 * i / count) / .5);
    if (reach <= 0) return;
    const bend = (right - left) * .5;
    ctx.save();
    ctx.beginPath(); ctx.rect(left, 0, (right + 26 - left) * reach, 720); ctx.clip();
    ctx.fillStyle = alpha(color, .32);
    ctx.beginPath(); ctx.moveTo(left, s0);
    ctx.bezierCurveTo(left + bend, s0, right - bend, t0, right, t0);
    ctx.lineTo(right, t1);
    ctx.bezierCurveTo(right - bend, t1, left + bend, s1, left, s1);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(right, t0, 24, size, Math.min(6, size / 2)); ctx.fill();
    const from = (s0 + s1) / 2, to = (t0 + t1) / 2;
    for (let particle = 0; particle < 3; particle++) {
      const travel = (frame.elapsed * .32 + particle / 3 + i * .21) % 1, rest = 1 - travel;
      // Both control points share the end heights, so x and y ease together.
      const x = left + (right - left) * (3 * rest * travel * travel * .5 + 3 * rest * rest * travel * .5 + travel ** 3);
      const y = from + (to - from) * (3 * rest * travel * travel + travel ** 3);
      disc(ctx, x, y, 3.5, alpha(ink, Math.sin(travel * Math.PI) * .9));
    }
    ctx.restore();
    const line = Math.max(to - 4, labelFloor);
    labelFloor = line + 54;
    ctx.save();
    ctx.globalAlpha *= smoothChart((reach - .7) / .3);
    text(ctx, label, right + 44, line, { size: 22, bold: true, width: 330 });
    text(ctx, withShare(chart, value, values[i] / total), right + 44, line + 24,
      { size: 17, numeric: true, color: muted, width: 330 });
    ctx.restore();
  });
  if (chart.highlight_metric && frame.progress === 1) pill(ctx, chart.highlight_metric, 520, 172, accents[variant]);
}

// A hundred dots, coloured in column by column, so shares read like a tally.
function drawDots(ctx: CanvasRenderingContext2D, chart: Chart, frame: ChartFrame, variant: number) {
  const values = chart.series.map(point => Math.max(0, point.value));
  const total = values.reduce((sum, value) => sum + value, 0) || 1;
  const counts = dotShares(values), time = cueTime(frame);
  const owner = counts.flatMap((dots, i) => Array.from({ length: dots }, () => i));
  for (let dot = 0; dot < 100; dot++) {
    const x = 165 + Math.floor(dot / 5) * 50, y = 208 + dot % 5 * 50;
    const shown = owner[dot] === undefined ? 0 : smoothChart((time - dot / 100 * .9) / .07);
    ctx.strokeStyle = grid; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.stroke();
    if (shown > 0) disc(ctx, x, y, 17 * (.4 + .6 * shown), alpha(accents[(variant + owner[dot]) % accents.length], shown));
  }
  legend(ctx, chart, frame, variant, 500, values.map(value => value / total));
  if (chart.highlight_metric && frame.progress === 1) pill(ctx, chart.highlight_metric, 1040, 172, accents[variant]);
}

export function drawChart(ctx: CanvasRenderingContext2D, chart: Chart, timing: number | ChartFrame, variant = 0, theme: ChartTheme = "classic") {
  useTheme(theme);
  const progress = typeof timing === "number" ? clamp01(timing) : timing.progress;
  const frame = typeof timing === "number" ? { progress, setup: 1, elapsed: progress, seconds: 1, effectEnd: 1 } : timing;
  const accent = accents[((variant % accents.length) + accents.length) % accents.length];
  ctx.save();
  editorialCanvas(ctx);
  ctx.globalAlpha = smoothChart(frame.setup);
  text(ctx, chart.title, 64, 86, serifTitle ? { size: 41, width: 1145, title: true } : { size: 39, width: 1145, bold: true });
  strokeLine(ctx, 65, 118, 1212, 118, grid, 1);
  if (chart.series.length) {
    if (chart.type === "metric_counter") {
      const metric = chart.series[chart.series.length - 1];
      text(ctx, metric.label, 80, 292, { color: muted, size: 29 });
      if (frame.progress > 0) drawMetricCounter(ctx, amount(metric.value, chart.unit ?? ""), 77, 457, 119, frame.progress);
      if (chart.highlight_metric && frame.progress === 1) pill(ctx, chart.highlight_metric, 395, 520, accent);
    } else if (chart.type === "line") drawLineChart(ctx, chart, frame, accent);
    else if (chart.type === "comparison") drawComparison(ctx, chart, frame, accent);
    else if (chart.type === "donut") drawDonut(ctx, chart, frame, ((variant % accents.length) + accents.length) % accents.length);
    else if (chart.type === "network") drawNetwork(ctx, chart, frame, accent);
    else if (chart.type === "flow") drawFlow(ctx, chart, frame, ((variant % accents.length) + accents.length) % accents.length);
    else if (chart.type === "dots") drawDots(ctx, chart, frame, ((variant % accents.length) + accents.length) % accents.length);
    else drawBarChart(ctx, chart, frame, accent);
  }
  ctx.restore();
}

type Datum = {label:string; value:number};
export type DataOperation =
  | {kind:"comparison"; left:Datum; right:Datum; delta_highlight?:string}
  | ({kind:"anchor_block"; id:string; color?:string} & Datum)
  | ({kind:"attach_block"; id:string; to_id:string; total_label:string} & Datum)
  | {kind:"split_growth"; parent_id:string; primary_growth:Datum; secondary_growth:Datum & {spotlight:boolean}}
  | {kind:"resolution"; total:number; highlighted_callout:string};
export interface DataBeat {
  carry_forward:boolean; cue_phrase:string; operations:DataOperation[];
  purpose:string; before:string; during:string; after:string; pause_seconds:number;
}

export function drawOperations(ctx:CanvasRenderingContext2D, history:DataOperation[], current:DataOperation[], progress:number, unit:string, variant=0, setup=1) {
  const positions = new Map<string,number>();
  const fmt = (n:number) => amount(n, unit);
  const hue=(160+variant*137.5)%360;
  useTheme("classic");
  ctx.save();
  editorialCanvas(ctx);
  const label=(value:string,x:number,y:number,size=32)=>{
    ctx.fillStyle="#fff"; ctx.font="bold "+size+"px sans-serif"; ctx.fillText(value,x,y,500);
  };
  function paint(op:DataOperation,t:number) {
    if(op.kind==="comparison"){
      [op.left,op.right].forEach((side,i)=>{
        label(side.label,80+610*i,82);
        if (t > 0) drawMetricCounter(ctx, fmt(side.value), 80+610*i, 155, 60, t);
      });
      if(op.delta_highlight && t === 1) label(op.delta_highlight,690,203,26);
    } else if(op.kind==="anchor_block" || op.kind==="attach_block"){
      const x=op.kind==="anchor_block"?80:(positions.get(op.to_id)??80)+425;
      positions.set(op.id,x);
      ctx.fillStyle=variant?`hsl(${hue+(op.kind==="anchor_block"?0:35)} 52% 38%)`:op.kind==="anchor_block"?(op.color||"#21587b"):"#28775e";
      ctx.fillRect(x,310,405*t,98);
      if(t>.5){label(op.label+" "+fmt(op.value),x+12,369);if(op.kind==="attach_block")label(op.total_label,x,292)}
    } else if(op.kind==="split_growth"){
      const parent=positions.get(op.parent_id)??505;
      const anchor=positions.values().next().value??80;
      [op.primary_growth,op.secondary_growth].forEach((part,i)=>{
        const x=i?parent:anchor, y=405+88*t;
        ctx.fillStyle=i&&op.secondary_growth.spotlight?"#ffd16d":variant?`hsl(${hue} 72% 65%)`:"#68bde3";
        ctx.fillRect(x,y,i?32:88,32);
        if(t>.35)label(part.label+" "+fmt(part.value),x,y+72,28);
        if(i&&t>.7){ctx.strokeStyle="#ffd16d";ctx.strokeRect(x-5,y-5,42,42)}
      });
    } else {
      drawMetricCounter(ctx, fmt(op.total), 930, 345, Math.min(58, 270 / Math.max(1, fmt(op.total).length) / .605), t);
      if (t === 1) label(op.highlighted_callout,930,405,27);
    }
  }
  history.forEach(op=>paint(op,1));
  if (!history.length && progress === 0 && current[0]?.kind === "comparison") {
    ctx.save(); ctx.globalAlpha = smoothChart(setup); paint(current[0], 0); ctx.restore();
  }
  current.forEach((op,i)=>{const t=Math.min(1,Math.max(0,progress*current.length-i));if(t>0)paint(op,t*t*(3-2*t))});
  ctx.restore();
}
