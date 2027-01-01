import { describe, expect, it } from "vitest";
import {
  sanitizeScenePrompt,
  sceneNegativePrompt,
  sceneTextRule,
} from "../../supabase/functions/_shared/whiteboardLabels";
import { singleFramePrompt } from "../../supabase/functions/_shared/videoFrameComposition";

const labelledScene =
  "A partly drawn figure of Alex slides a paper strip marked 'Minimum payment' toward two outlined boxes labeled 'Interest' and 'Principal' on a solid white background.";

describe("Whiteboard scene labels", () => {
  it("keeps the quoted labels a Whiteboard scene asks for", () => {
    const cleaned = sanitizeScenePrompt(labelledScene, true);
    expect(cleaned).toContain("'Minimum payment'");
    expect(cleaned).toContain("'Interest'");
    expect(cleaned).toContain("'Principal'");
  });

  it("still strips quoted labels for every other video type", () => {
    const cleaned = sanitizeScenePrompt(labelledScene, false);
    expect(cleaned).not.toContain("Minimum payment");
    expect(cleaned).not.toContain("Principal");
  });

  it("permits only short quoted labels in the Whiteboard text rule", () => {
    expect(sceneTextRule(true)).not.toContain("Absolutely no text");
    expect(sceneTextRule(true)).toContain("short exact labels");
    expect(sceneTextRule(false)).toBe("Absolutely no text, letters, words, logos or watermarks.");
  });

  it("drops text-suppressing negatives for Whiteboard only", () => {
    expect(sceneNegativePrompt(true)).not.toContain("typography");
    expect(sceneNegativePrompt(true)).not.toContain("letters");
    expect(sceneNegativePrompt(false)).toContain("typography");
  });

  it("no longer tells the Whiteboard frame to avoid all text", () => {
    expect(singleFramePrompt(labelledScene, true)).not.toContain("no text");
    expect(singleFramePrompt(labelledScene, false)).toContain("no text");
  });
});
