export const boardWidth = 384;
export const boardHeight = 216;
export type BoardPoint = { x: number; y: number };
export interface BoardStroke {
  points: number[];
  color: string;
  component?: number;
  travel?: number;
  path?: BoardPoint[];
  phase?: "outline" | "fill";
  perimeter?: boolean;
  brushWidth?: number;
  boardBeat?: number;
  frame?: boolean;
}

type Edge = { from: number; to: number; direction: number };
const stride = boardWidth + 1;
export const pixelPoint = (pixel: number): BoardPoint => ({
  x: pixel % boardWidth + .5, y: Math.floor(pixel / boardWidth) + .5,
});

function vectorPaths(edges: Edge[]) {
  const outgoing = new Map<number, Edge[]>();
  const incoming = new Set<number>();
  for (const edge of edges) {
    const choices = outgoing.get(edge.from) ?? [];
    choices.push(edge);
    outgoing.set(edge.from, choices);
    incoming.add(edge.to);
  }
  const unused = new Set(edges);
  const paths: BoardPoint[][] = [];
  const point = (id: number) => ({ x: id % stride, y: Math.floor(id / stride) });
  // Open seams first. At a diagonal contact, prefer the right turn so the two
  // touching perimeters remain separate closed loops.
  for (const seed of [...edges.filter(edge => !incoming.has(edge.from)), ...edges]) {
    if (!unused.has(seed)) continue;
    const path = [point(seed.from)];
    let edge: Edge | undefined = seed;
    while (edge) {
      unused.delete(edge);
      path.push(point(edge.to));
      if (edge.to === seed.from) break;
      const candidates: Edge[] = outgoing.get(edge.to) ?? [];
      const direction: number = edge.direction;
      edge = [1, 0, 3, 2].map(turn => (direction + turn) % 4)
        .map(next => candidates.find(candidate => candidate.direction === next && unused.has(candidate)))
        .find(Boolean);
    }
    paths.push(path);
  }
  return paths;
}

function smoothPath(path: BoardPoint[]) {
  const first = path[0], last = path[path.length - 1];
  const closed = first.x === last.x && first.y === last.y;
  const inner = path.slice(1, -1).filter((p, i) => {
    const before = path[i], after = path[i + 2];
    return (p.x - before.x) * (after.y - p.y) !== (p.y - before.y) * (after.x - p.x);
  });
  const vertices = closed ? [first, ...inner] : [first, ...inner, last];
  const toward = (p: BoardPoint, q: BoardPoint) => {
    const ratio = Math.min(.24, .34 / Math.max(.01, Math.hypot(q.x - p.x, q.y - p.y)));
    return { x: p.x + (q.x - p.x) * ratio, y: p.y + (q.y - p.y) * ratio };
  };
  const rounded = vertices.flatMap((p, i) => !closed && (i === 0 || i === vertices.length - 1) ? [p] : [
    toward(p, vertices[(i + vertices.length - 1) % vertices.length]),
    toward(p, vertices[(i + 1) % vertices.length]),
  ]);
  if (closed) rounded.push(rounded[0]);
  return rounded;
}

function inkColor(pixels: Uint8ClampedArray, members: number[]) {
  const rgb = [0, 0, 0];
  for (const p of members) for (let c = 0; c < 3; c++) rgb[c] += pixels[p * 4 + c];
  return `rgb(${rgb.map(v => Math.round(v / members.length)).join(",")})`;
}

export function extractBoardStrokes(pixels: Uint8ClampedArray, inkThreshold = 216, traceOnly = false): BoardStroke[] {
  const labels = new Int32Array(boardWidth * boardHeight);
  const ink = new Uint8Array(labels.length);
  for (let p = 0; p < labels.length; p++) {
    const i = p * 4;
    ink[p] = Number(Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < inkThreshold);
  }
  function member(x: number, y: number, label: number) {
    return x >= 0 && y >= 0 && x < boardWidth && y < boardHeight && labels[y * boardWidth + x] === label;
  }
  const strokes: BoardStroke[] = [];
  for (let seed = 0; seed < labels.length; seed++) {
    if (!ink[seed] || labels[seed]) continue;
    const label = seed + 1, points = [seed];
    labels[seed] = label;
    for (let i = 0; i < points.length; i++) {
      const x = points[i] % boardWidth, y = Math.floor(points[i] / boardWidth);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, p = ny * boardWidth + nx;
        if (nx < 0 || ny < 0 || nx >= boardWidth || ny >= boardHeight || !ink[p] || labels[p]) continue;
        labels[p] = label;
        points.push(p);
      }
    }
    // Preserve dots and antialiased flecks as marker dabs.
    if (points.length <= 2) {
      strokes.push({ points, component: seed, color: inkColor(pixels, points) });
      continue;
    }
    const outline: Edge[] = [], seams: Edge[] = [];
    const diagonals = new Map<number, number[]>();
    const contrast = (p: number, q: number) => {
      const a = p * 4, b = q * 4;
      const r = pixels[a] - pixels[b], g = pixels[a + 1] - pixels[b + 1], bDiff = pixels[a + 2] - pixels[b + 2];
      if (Math.hypot(r, g, bDiff) <= 112) return 0;
      return .213 * r + .715 * g + .072 * bDiff > 0 ? 1 : -1;
    };
    for (const p of points) {
      const x = p % boardWidth, y = Math.floor(p / boardWidth), a = y * stride + x;
      const up = member(x, y - 1, label), right = member(x + 1, y, label);
      const down = member(x, y + 1, label), left = member(x - 1, y, label);
      if (!up) outline.push({ from: a, to: a + 1, direction: 0 });
      if (!right) outline.push({ from: a + 1, to: a + stride + 1, direction: 1 });
      if (!down) outline.push({ from: a + stride + 1, to: a + stride, direction: 2 });
      if (!left) outline.push({ from: a + stride, to: a, direction: 3 });
      if (up && left && right && down) {
        // Orient the seam around the darker side, so interior color islands
        // trace as connected contours rather than jumping at every corner.
        const horizontal = contrast(p, p + 1), vertical = contrast(p, p + boardWidth);
        if (horizontal) seams.push(horizontal < 0 ? { from: a + 1, to: a + stride + 1, direction: 1 }
          : { from: a + stride + 1, to: a + 1, direction: 3 });
        if (vertical) seams.push(vertical > 0 ? { from: a + stride, to: a + stride + 1, direction: 0 }
          : { from: a + stride + 1, to: a + stride, direction: 2 });
      }
      const diagonal = x - y;
      const row = diagonals.get(diagonal) ?? [];
      row.push(p);
      diagonals.set(diagonal, row);
    }
    for (const [edges, perimeter] of [[outline, true], [seams, false]] as const) {
      for (const path of vectorPaths(edges)) {
        if (!perimeter && path.length < 3) continue;
        strokes.push({ points: [seed], path: smoothPath(path), component: seed,
          color: perimeter ? "#1a1918" : "#34302e", phase: "outline", perimeter });
      }
    }
    let sweep: number[] = [];
    function flush() {
      if (!sweep.length) return;
      strokes.push({ points: sweep, path: sweep.map(pixelPoint), component: seed, phase: "fill", ...(traceOnly ? { brushWidth: sweep.length > 12 ? 5.4 : 4.6 } : {}), color: inkColor(pixels, sweep) });
      sweep = [];
    }
    // +45 degree runs, alternately reversed. Only connect sweeps when the
    // connector remains in the ink island; holes receive real pen lifts.
    const intersected = [...diagonals.keys()].sort((a, b) => a - b);
    const first = intersected[0], last = intersected[intersected.length - 1];
    if (!traceOnly && (last - first < 3 || points.length < 9 || !points.some(p => {
      const x = p % boardWidth, y = Math.floor(p / boardWidth);
      return member(x - 1, y, label) && member(x + 1, y, label) && member(x, y - 1, label) && member(x, y + 1, label);
    }))) continue;
    const rows = intersected.filter(d => (d - first) % 3 === 0 || d === last);
    for (const [index, diagonal] of rows.entries()) {
      const direction = index % 2 ? -1 : 1;
      const row = diagonals.get(diagonal)!.sort((a, b) => (a - b) * direction);
      for (let i = 0; i < row.length; i++) {
        const p = row[i];
        const previous = sweep[sweep.length - 1];
        if (previous !== undefined && (i ? Math.abs(p - previous) !== stride : !connect(previous, p))) flush();
        sweep.push(p);
      }
    }
    flush();
    function connect(a: number, b: number) {
      const p = pixelPoint(a), q = pixelPoint(b), distance = Math.hypot(p.x - q.x, p.y - q.y);
      if (distance > 6) return false;
      for (let i = 1; i < Math.ceil(distance); i++) {
        const f = i / Math.ceil(distance);
        if (!member(Math.floor(p.x + (q.x - p.x) * f), Math.floor(p.y + (q.y - p.y) * f), label)) return false;
      }
      return true;
    }
  }
  return strokes;
}
