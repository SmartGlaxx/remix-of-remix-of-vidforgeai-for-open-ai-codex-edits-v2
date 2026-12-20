import { describe, expect, it, vi } from "vitest";
import { dataLookBrief, dataLookId, dataLooks, fitDataLook } from "../../supabase/functions/_shared/dataLooks";
import { choosePresentation } from "../components/explainer/dataPresentation.mjs";
import { dotShares, networkLayout } from "../components/explainer/chartMath";
import { drawChart, type Chart } from "../components/explainer/drawChart";

const series = (...values: number[]) => values.map(value => ({ value }));

describe("Data Animation looks", () => {
  it("draws every scene in the look the owner picked", () => {
    expect(fitDataLook({ type: "bar", series: series(5, 3, 2) }, "network")).toBe("network");
    expect(fitDataLook({ type: "line", series: series(5, 3) }, "flow")).toBe("flow");
    expect(fitDataLook({ type: "donut", series: series(60, 40) }, "dots")).toBe("dots");
    expect(fitDataLook({ type: "comparison", series: series(4, 9) }, "bars")).toBe("comparison");
  });
  it("lets the automatic mix keep whichever drawable type the planner chose", () => {
    expect(fitDataLook({ type: "network", series: series(5, 3, 2) }, "mixed")).toBe("network");
    expect(fitDataLook({ type: "line", series: series(1, 2, 3) }, "mixed")).toBe("line");
  });
  it("falls back to bars or one counter when the figures cannot be drawn in the look", () => {
    expect(fitDataLook({ type: "network", series: series(5, 3) }, "network")).toBe("bar");
    expect(fitDataLook({ type: "flow", series: series(5, -3) }, "flow")).toBe("bar");
    expect(fitDataLook({ type: "line", series: series(5) }, "curve")).toBe("metric_counter");
  });
  it("ignores an unknown saved look and tells the planner to stay with diagrams", () => {
    expect(dataLookId("network")).toBe("network");
    expect(dataLookId("toString")).toBeUndefined();
    expect(dataLookId(undefined)).toBeUndefined();
    for (const look of Object.keys(dataLooks) as (keyof typeof dataLooks)[]) {
      expect(dataLookBrief(look)).toContain("never an illustration");
      expect(dataLookBrief(look)).toContain("dataBeat to null");
    }
  });
  it("never swaps a repeated chart for an illustration once a look is chosen", () => {
    const scene = { chart: { type: "network", title: "Hubs" } };
    const history = [{ family: "network", variant: 0, end: 10 }];
    expect(choosePresentation(scene, history, 12).family).toBe("illustration");
    expect(choosePresentation(scene, history, 12, true)).toMatchObject({ family: "network", variant: 1, theme: "dark" });
  });
  it("shares a hundred dots exactly and keeps the hub in the middle", () => {
    expect(dotShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(dotShares([62, 9, 29])).toEqual([62, 9, 29]);
    expect(dotShares([0, 0])).toEqual([0, 0]);
    const nodes = networkLayout(5, 2);
    expect(nodes[2]).toEqual({ x: 640, y: 372 });
    expect(new Set(nodes.map(node => Math.round(node.x) + ":" + Math.round(node.y))).size).toBe(5);
  });
  it("keeps the earlier colours for videos made without a look", () => {
    const fills: string[] = [];
    const pen = new Proxy({} as Record<string, unknown>, {
      get: (target, key) => target[key as string] ?? (target[key as string] = vi.fn(() => undefined)),
      set: (_, key, value) => { if (key === "fillStyle") fills.push(String(value)); return true; },
    });
    const chart: Chart = { type: "bar", title: "Lines", cue_phrase: "", series: [{ label: "North", value: 5 }] };
    drawChart(pen as unknown as CanvasRenderingContext2D, chart, 1, 0, "dark");
    expect(fills[0]).toBe("#0c0c0e");
    fills.length = 0;
    drawChart(pen as unknown as CanvasRenderingContext2D, chart, 1);
    expect(fills[0]).toBe("#121921");
    expect(fills).toContain("#76d9bd");
  });
  it("labels every node, part and share in the new chart types", () => {
    const pen = new Proxy({ fillText: vi.fn() } as Record<string, unknown>, {
      get: (target, key) => target[key as string] ?? (target[key as string] = vi.fn(() => undefined)),
      set: () => true,
    });
    for (const type of ["network", "flow", "dots"] as const) {
      const chart: Chart = { type, title: "Lines", cue_phrase: "", unit: "m", series: [{ label: "North", value: 50 }, { label: "West", value: 30 }, { label: "East", value: 20 }] };
      (pen.fillText as ReturnType<typeof vi.fn>).mockClear();
      drawChart(pen as unknown as CanvasRenderingContext2D, chart, 1);
      const written = (pen.fillText as ReturnType<typeof vi.fn>).mock.calls.map(call => call[0]);
      expect(written).toEqual(expect.arrayContaining(["Lines", "North", "West", "East"]));
      expect(written.join(" ")).toContain("50m");
    }
  });
});
