import { expect, it } from "vitest";
import { advancedTools, nextStage, stageOf, stagePath, stages } from "./workflow";

it("runs every video through Script, Visuals, Generate, Edit and Export", () => {
  expect(stages.map((stage) => stage.label)).toEqual(["Script", "Visuals", "Generate", "Edit", "Export"]);
  expect(stages.map(stagePath)).toEqual(["/dashboard/script", "/dashboard/storyboard", "/dashboard/director", "/dashboard/final-cut", "/dashboard/export"]);
});

it("opens each director tool inside the step it belongs to", () => {
  expect(stageOf("story-canvas")?.id).toBe("script");
  expect(stageOf("story-frames")?.id).toBe("visuals");
  expect(stageOf("shot-lab")?.id).toBe("generate");
  expect(stageOf("music")?.id).toBe("edit");
  expect(stageOf("settings")).toBeUndefined();
  expect(advancedTools.map((tool) => tool.id)).toEqual(["story-canvas", "story-frames", "shot-lab", "music"]);
});

it("leads from each step to the next and ends at Export", () => {
  expect(nextStage(stageOf("shot-lab")!)?.label).toBe("Edit");
  expect(nextStage(stageOf("export")!)).toBeUndefined();
});
