// Animation looks an owner can pick for a Data Animation video. Each look
// limits the planner to the chart types drawn in that look.
export const dataChartTypes = ["bar", "line", "metric_counter", "comparison", "donut", "network", "flow", "dots"] as const;
export type DataChartType = typeof dataChartTypes[number];
export const legacyDataChartTypes: readonly DataChartType[] = ["bar", "line", "metric_counter", "comparison", "donut"];

export const dataLooks = {
  mixed: { name: "Automatic mix", description: "Picks the best visual for each scene.", types: dataChartTypes,
    brief: "Choose the type that explains each beat best and change type between consecutive scenes." },
  network: { name: "Network", description: "Hubs and links that light up as they connect.", types: ["network"],
    brief: "Use type network on every scene: 3–8 series entries are nodes, the first is the central hub the others connect to, and value is each node's relative size." },
  curve: { name: "Growth curve", description: "A glowing curve traced across the axes.", types: ["line"],
    brief: "Use type line on every scene with 3–8 points in order along one trend." },
  bars: { name: "Bars", description: "Bars rising side by side to compare values.", types: ["bar", "comparison"],
    brief: "Use type bar or comparison on every scene." },
  flow: { name: "Flow", description: "One source streaming out into its parts.", types: ["flow"],
    brief: "Use type flow on every scene: 2–8 nonnegative series entries are the parts one total splits into." },
  dots: { name: "Dot grid", description: "A hundred dots filling in to show shares.", types: ["dots"],
    brief: "Use type dots on every scene: nonnegative series entries are shares of one whole, drawn as a grid of 100 dots." },
  rings: { name: "Rings", description: "A ring sweeping round into its segments.", types: ["donut"],
    brief: "Use type donut on every scene with at least two nonnegative categories." },
  counter: { name: "Big number", description: "One figure rolling up like an odometer.", types: ["metric_counter"],
    brief: "Use type metric_counter on every scene: one headline figure per scene." },
} as const satisfies Record<string, { name: string; description: string; types: readonly DataChartType[]; brief: string }>;
export type DataLook = keyof typeof dataLooks;

export const dataLookId = (value: unknown): DataLook | undefined =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(dataLooks, value) ? value as DataLook : undefined;

export function dataLookBrief(look: DataLook) {
  return "Every scene is an animated vector diagram on a dark canvas, in the manner of a mathematics explainer: glowing lines, nodes and figures, never an illustration, photograph or scenery. Set visual_mode to chart and dataBeat to null on every scene. " +
    "Besides bar, line, metric_counter, comparison and donut, chart types include network (linked nodes with signals travelling between them), flow (one total streaming into its parts) and dots (shares of a whole as 100 dots). " +
    dataLooks[look].brief;
}

type Series = { value: number }[];
function drawable(type: DataChartType, series: Series) {
  const shares = series.every(point => point.value >= 0) && series.some(point => point.value > 0);
  if (type === "network") return series.length >= 3;
  if (type === "flow" || type === "donut") return series.length >= 2 && shares;
  if (type === "dots") return shares;
  if (type === "line" || type === "comparison") return series.length >= 2;
  return true;
}

// The look decides the type, unless the scene's figures cannot be drawn that
// way; then the scene falls back to a plain bar chart or a single counter.
export function fitDataLook(chart: { type: DataChartType; series: Series }, look: DataLook): DataChartType {
  const allowed: readonly DataChartType[] = dataLooks[look].types;
  return [chart.type, ...allowed].find(type => allowed.includes(type) && drawable(type, chart.series))
    ?? (chart.series.length > 1 ? "bar" : "metric_counter");
}
