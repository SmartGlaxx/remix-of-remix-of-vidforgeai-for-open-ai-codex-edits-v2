import { describe, expect, it } from "vitest";
import { estimatedNarrationSeconds, formatNarrationDuration, targetWordCount } from "../../supabase/functions/_shared/narrationDraft";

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
});
