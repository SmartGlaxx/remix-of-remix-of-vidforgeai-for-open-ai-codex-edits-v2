import { describe, expect, it } from "vitest";
import { spreadCues, timedCues, toSrt, toVtt } from "@/components/explainer/closedCaptions";

describe("closed captions", () => {
  it("gives each spoken line time in proportion to its words", () => {
    // 2 words + 6 words across 8 seconds: one second per word.
    expect(spreadCues(["Hello there.", "This line has six words total."], 8)).toEqual([
      { start: 0, end: 2, text: "Hello there." },
      { start: 2, end: 8, text: "This line has six words total." },
    ]);
  });

  it("shows a line once when the next picture repeats it", () => {
    expect(spreadCues(["He writes.", "He writes.", "He stands."], 4).map((cue) => cue.text)).toEqual(["He writes.", "He stands."]);
    expect(timedCues([{ text: "He writes.", seconds: 3 }, { text: "He writes.", seconds: 2 }])).toEqual([{ start: 0, end: 5, text: "He writes." }]);
  });

  it("keeps a silent shot's time so later captions stay in step", () => {
    expect(timedCues([{ text: "One.", seconds: 2 }, { text: "", seconds: 3 }, { text: "Two.", seconds: 1 }])).toEqual([
      { start: 0, end: 2, text: "One." },
      { start: 5, end: 6, text: "Two." },
    ]);
  });

  it("splits a long line into captions of at most ten words that fill its time", () => {
    const line = Array.from({ length: 24 }, (_, i) => `w${i + 1}`).join(" ");
    const cues = timedCues([{ text: line, seconds: 12 }]);
    expect(cues.map((cue) => cue.text.split(" ").length)).toEqual([8, 8, 8]);
    expect(cues.map((cue) => [cue.start, cue.end])).toEqual([[0, 4], [4, 8], [8, 12]]);
  });

  it("has no captions without a known length", () => {
    expect(spreadCues(["Hello."], 0)).toEqual([]);
  });

  it("writes SRT and player captions with the right time formats", () => {
    const cues = [{ start: 0, end: 2.5, text: "Hello." }, { start: 3661.25, end: 3662, text: "Bye." }];
    expect(toSrt(cues)).toBe("1\n00:00:00,000 --> 00:00:02,500\nHello.\n\n2\n01:01:01,250 --> 01:01:02,000\nBye.\n");
    expect(toVtt(cues)).toBe("WEBVTT\n\n00:00:00.000 --> 00:00:02.500\nHello.\n\n01:01:01.250 --> 01:01:02.000\nBye.\n");
  });
});
