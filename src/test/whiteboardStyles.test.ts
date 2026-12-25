import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { sceneArtPrompt } from "../components/explainer/formatArt.mjs";
import { getWhiteboardStyle, whiteboardStyles } from "../components/explainer/whiteboardStyles.mjs";
import { formFromVideo, type VideoRecord } from "../components/explainer/projectVideo";

it("provides 32 distinct presets with the shared foreground-only rules", () => {
  expect(whiteboardStyles).toHaveLength(32);
  expect(new Set(whiteboardStyles.map(style => style.id)).size).toBe(32);
  expect(whiteboardStyles[0].id).toBe("classic-clipart");
  for (const style of whiteboardStyles) {
    expect(style.direction).toContain("pure blank white background (#FFFFFF)");
    expect(style.direction).toMatch(/every corner and between subjects/);
    expect(style.direction).toMatch(/ink islands distinct and self-contained/);
    expect(style.direction).toMatch(/Leave the drawing hand and marker out/);
    expect(style.direction).toMatch(/No scenery.*vignette.*drop shadows/);
  }
  expect(getWhiteboardStyle(undefined)).toBe(whiteboardStyles[0]);
  expect(getWhiteboardStyle("invalid")).toBe(whiteboardStyles[0]);
  expect(readFileSync("supabase/functions/_shared/whiteboardStyles.mjs"))
    .toEqual(readFileSync("src/components/explainer/whiteboardStyles.mjs"));
});

it.each(["hyper-realistic", "charcoal-sketch", "stylized-3d"])("sends %s to the image provider in its own medium", id => {
  const style = getWhiteboardStyle(id);
  const prompt = sceneArtPrompt("whiteboard", "2D vector clipart", "Host", { world: "Painted sky" },
    "Setting: A hillside at sunrise. Subject: An engineer holds a white circuit board.", id);
  expect(prompt).toContain(style.direction);
  expect(prompt).toContain("An engineer holds a white circuit board.");
  expect(prompt).not.toMatch(/2D vector|hillside at sunrise|Painted sky/);
});

it("restores visual options from a video and defaults old videos to classic art", () => {
  const saved = { topic: "Overview", seconds: 60, format: "whiteboard" } as VideoRecord;
  expect(formFromVideo(saved, "whiteboard").form).toMatchObject({
    whiteboardStyle: "classic-clipart", whiteboardTransition: "auto",
  });
  expect(formFromVideo({ ...saved, whiteboard_style: "bw-photo", whiteboard_transition: "push_down" }, "whiteboard").form)
    .toMatchObject({ whiteboardStyle: "bw-photo", whiteboardTransition: "push_down" });
});
