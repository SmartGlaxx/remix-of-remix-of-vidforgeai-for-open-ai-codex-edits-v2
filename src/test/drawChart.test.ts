import { describe, expect, it, vi } from "vitest";
import { barGeometry, barGrowth, barWindows, chartScale, curvePoint, measureChartLine, monotoneCurves } from "../components/explainer/chartMath";
import { dataCueWindow, dataFrame, planDataCue } from "../components/explainer/dataCue";
import { chartSoundEvents } from "../components/explainer/dataAudio";
import { drawChart, type Chart } from "../components/explainer/drawChart";

const chart: Chart = { title: "Net change", type: "bar", unit: "$", cue_phrase: "one hundred",
  series: [{ label: "Before", value: -40 }, { label: "After", value: 100 }] };

describe("editorial charts", () => {
  it("interpolates line nodes, preserves direction and never invents a higher peak", () => {
    const points = [{ x: 0, y: 12 }, { x: 24, y: 1 }, { x: 37, y: 9 }, { x: 54, y: 9 }, { x: 100, y: 5 }];
    const curves = monotoneCurves(points);
    expect(curves).toHaveLength(4);
    curves.forEach((curve, i) => {
      expect(curvePoint(curve, 0)).toEqual(points[i]);
      expect(curvePoint(curve, 1)).toEqual(points[i + 1]);
      const low = Math.min(points[i].y, points[i + 1].y), high = Math.max(points[i].y, points[i + 1].y);
      for (let t = .01; t < 1; t += .01) {
        const point = curvePoint(curve, t);
        expect(point.y).toBeGreaterThanOrEqual(low - 1e-9);
        expect(point.y).toBeLessThanOrEqual(high + 1e-9);
      }
    });
    expect(curves[0].c2.y).toBe(1);
    expect(curves[1].c1.y).toBe(1);
    const path = measureChartLine(curves), tips = Array.from({ length: 101 }, (_, i) => path.tipX(i / 100));
    expect(tips[0]).toBe(0);
    expect(tips[100]).toBe(100);
    expect(tips.every((x, i) => !i || x > tips[i - 1])).toBe(true);
  });

  it("anchors signed bars to zero, clamps to the plot, and creates legible signed ticks", () => {
    const scale = chartScale([-34, 94], 220, 540);
    expect(scale.ticks).toContain(0);
    expect(scale.ticks.length).toBeGreaterThanOrEqual(5);
    expect(scale.ticks.length).toBeLessThanOrEqual(6);
    expect(scale.y(-1e8)).toBe(540);
    expect(scale.y(1e8)).toBe(220);
    expect(barGeometry(scale, -34, .5)).toMatchObject({ top: scale.zero, end: scale.y(-17), negative: true });
    expect(barGeometry(scale, 94, .5)).toMatchObject({ top: scale.y(47), end: scale.y(47), negative: false });
    expect(barGeometry(scale, -999, 2).height).toBe(540 - scale.zero);
    expect(barGeometry(scale, 0, 1).height).toBe(0);
    expect(chartScale([-5, -2], 220, 540).zero).toBe(220);
    expect(chartScale([0, 0], 220, 540).zero).toBe(540);
  });

  it("cascades 60 ms apart and synchronizes its last apex and foley to the cue end", () => {
    const span = .85;
    const bars = barWindows(4, span);
    expect(bars.map(bar => bar.start)).toEqual([0, .06, .12, .18]);
    expect(bars[3].end).toBe(span);
    expect(barWindows(8, .1).every(bar => bar.end > bar.start && bar.end <= .1)).toBe(true);
    const sizes = Array.from({ length: 101 }, (_, i) => barGrowth(i / 100));
    expect(sizes[0]).toBe(0);
    expect(sizes[100]).toBe(1);
    expect(sizes.every((value, i) => !i || value >= sizes[i - 1])).toBe(true);
    const timeline = planDataCue({ line: "one hundred", phrase: "one hundred", speech: 2, audio: 2,
      words: [{ word: "one", start: .5, end: .64 }, { word: "hundred", start: .65, end: 1.35 }] });
    expect(chartSoundEvents(chart, timeline).at(-1)).toMatchObject({ kind: "apex", time: 1.35 });
  });

  it("prefers word alignment, falls back to phrase SRT, and holds through 1.5 seconds after speech", () => {
    const line = "It grew to one hundred this year.";
    const srt = "1\r\n00:00:01,111 --> 00:00:02,500\r\n<i>It grew to one hundred</i>\r\n\r\n2\r\n00:00:02,700 --> 00:00:03,000\r\nthis year.";
    const words = [{ word: "one", start: 1.65, end: 1.9 }, { word: "hundred", start: 1.91, end: 2.18 }];
    expect(dataCueWindow("One hundred", words, srt)).toEqual({ start: 1.65, end: 2.18 });
    expect(dataCueWindow("one hundred", [], srt)).toEqual({ start: 1.111, end: 2.5 });
    const plan = planDataCue({ line, phrase: "one hundred", speech: 3, audio: 3, words, srt });
    expect(plan.setupStart).toBeCloseTo(1.25);
    expect(plan.cueEnd).toBe(2.18);
    expect(plan.duration).toBe(4.5);
    expect(dataFrame(plan, 1.45)).toMatchObject({ progress: 0 });
    expect(dataFrame(plan, 1.45).setup).toBeCloseTo(.5);
    expect(dataFrame(plan, 2.179).progress).toBeLessThan(1);
    expect(dataFrame(plan, 2.18).progress).toBe(1);
    expect(dataFrame(plan, 4.49).progress).toBe(1);
    const progress = Array.from({ length: 151 }, (_, i) => dataFrame(plan, i / 30).progress);
    expect(progress.every((value, i) => value >= (progress[i - 1] ?? 0))).toBe(true);
  });

  it("gives opening cues a full pre-roll and uses measured legacy split audio", () => {
    const plan = planDataCue({ line: "one hundred", phrase: "one hundred", speech: 1, audio: 1,
      words: [{ word: "one", start: 0, end: .012 }, { word: "hundred", start: .012, end: .045 }] });
    expect(plan.audioOffset).toBe(.4);
    expect(plan.cueStart).toBe(.4);
    expect(plan.cueEnd).toBeCloseTo(.445);
    expect(plan.duration).toBeCloseTo(2.9);
    const split = planDataCue({ line: "It reached one hundred", phrase: "one hundred", speech: 2.7, audio: 2.9,
      split: { start: 1.4, line: "one hundred", duration: 1.3 } });
    expect(split.cueStart).toBe(1.4);
    expect(split.cueEnd).toBe(2.7);
    expect(split.duration).toBe(4.2);
  });

  it("uses bottom caps for negative values and sweeps a proportional donut", () => {
    const fillText = vi.fn(), roundRect = vi.fn(), arc = vi.fn();
    const ctx = new Proxy({ fillText, roundRect, arc, createLinearGradient: () => ({ addColorStop: vi.fn() }) },
      { get: (target, key) => Reflect.get(target, key) ?? vi.fn() }) as unknown as CanvasRenderingContext2D;
    drawChart(ctx, chart, 1);
    expect(roundRect.mock.calls.some(call => JSON.stringify(call[4]) === "[0,0,10,10]")).toBe(true);
    expect(fillText.mock.calls.map(call => call[0])).toContain("−$40");
    arc.mockClear();
    drawChart(ctx, { ...chart, type: "donut", series: [{ label: "A", value: 25 }, { label: "B", value: 75 }] }, .5);
    const colored = arc.mock.calls.slice(1);
    expect(colored.length).toBe(2);
    expect(colored[0][3]).toBeCloseTo(-Math.PI / 2, 1);
    expect(colored[1][4]).toBeCloseTo(Math.PI / 2);
  });
});
