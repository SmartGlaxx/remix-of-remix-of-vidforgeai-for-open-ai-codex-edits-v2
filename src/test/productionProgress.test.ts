import { expect, it } from "vitest";
import { clipProductionProgress, exportProductionProgress } from "@/components/explainer/productionProgress";

it.each(["illustrated", "whiteboard", "comic", "data", "silhouette", "papercut", "motiongraphics", "kinetic", "maps", "scientific", "parallax"])("counts saved production milestones for %s", format => {
  const base = { state: "running", format, seconds: 30, scenes: [] };
  expect(exportProductionProgress(base, 3).percent).toBe(0);
  const scenes = [{ image: "saved.png", audio: "saved.mp3", saved: true }, {}, {}];
  const result = exportProductionProgress({ ...base, scenes }, 3);
  expect(result.percent).toBe(format === "comic" ? 43 : 46);
  expect(result.detail).toContain("1 of 3 clips saved");
  expect(exportProductionProgress({ ...base, scenes, state: "attention" }, 3).percent).toBe(result.percent);
  const all = Array.from({ length: 3 }, () => ({ saved: true }));
  expect(exportProductionProgress({ ...base, scenes: all }, 3).percent).toBeLessThan(100);
  expect(exportProductionProgress({ ...base, scenes: all, state: "done", output_path: "final.mp4" }, 3).percent).toBe(100);
});

it("counts specified diagrams and silent beats without requiring generated assets", () => {
  expect(exportProductionProgress({ state: "running", format: "data", seconds: 30,
    scenes: [{ chart: { series: [1] }, direction: { sound: "silence" } }] }, 1).percent).toBe(60);
});

it("keeps clip production below 100 until the final film is available", () => {
  expect(clipProductionProgress(0, 0, false)).toBe(0);
  expect(clipProductionProgress(1, 2, false)).toBe(47);
  expect(clipProductionProgress(2, 2, false)).toBe(95);
  expect(clipProductionProgress(2, 2, true)).toBe(100);
});