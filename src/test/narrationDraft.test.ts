import { describe, expect, it } from "vitest";
import { estimatedNarrationSeconds, formatNarrationDuration, narrationWordBounds, targetWordCount, withinNarrationTolerance } from "../../supabase/functions/_shared/narrationDraft";

describe("narration drafting targets", () => {
  it("uses the requested word count without changing it", () => {
    expect(targetWordCount({ mode: "words", value: 90 })).toBe(90);
  });

  it("converts video length to words at 140 words per minute", () => {
    expect(targetWordCount({ mode: "seconds", value: 60 })).toBe(140);
    expect(targetWordCount({ mode: "seconds", value: 45 })).toBe(105);
  });

  it("shows the estimated finished narration length", () => {
    expect(estimatedNarrationSeconds(105)).toBe(45);
    expect(formatNarrationDuration(estimatedNarrationSeconds(140))).toBe("1m 0s");
  });

  it("accepts a narration within 10% of the requested word count either way", () => {
    expect(narrationWordBounds(420)).toEqual({ min: 378, max: 462 });
    expect(withinNarrationTolerance(420, 420)).toBe(true);
    expect(withinNarrationTolerance(378, 420)).toBe(true);
    expect(withinNarrationTolerance(462, 420)).toBe(true);
    expect(withinNarrationTolerance(377, 420)).toBe(false);
    expect(withinNarrationTolerance(463, 420)).toBe(false);
  });

  it("keeps the same 10% allowance for a length requested in seconds", () => {
    const words = targetWordCount({ mode: "seconds", value: 180 });
    expect(words).toBe(420);
    expect(withinNarrationTolerance(390, words)).toBe(true);
    expect(withinNarrationTolerance(300, words)).toBe(false);
  });
});
