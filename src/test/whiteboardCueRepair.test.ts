import { describe, expect, it } from "vitest";
import { findCue, reconcileBoardCues, spokenTokens } from "../../supabase/functions/_shared/whiteboardCues";

const cue = (phrase: string, subject = phrase) => ({ phrase, subject, focus: [0.5, 0.5] as [number, number] });
const valid = (line: string, cues: { phrase: string }[]) => {
  const words = spokenTokens(line);
  let cursor = 0;
  return cues.length > 0 && cues.every(item => {
    const match = findCue(words, item.phrase, cursor);
    if (match) cursor = match.after;
    return match && item.phrase.length <= 140;
  });
};

describe("whiteboard cue repair", () => {
  const line = "[sighs] Every month, a small seed of savings goes into the jar. <break time=\"0.8s\" /> Over ten years, [whispers] it grows into a tall tree.";

  it("leaves correct cues untouched", () => {
    const cues = [cue("a small seed"), cue("the jar"), cue("a tall tree")];
    expect(reconcileBoardCues(line, cues)).toBe(cues);
  });

  it("ignores voice tags in the narration and inside cue phrases", () => {
    expect(spokenTokens(line)).not.toContain("sighs");
    expect(spokenTokens(line)).not.toContain("break");
    const fixed = reconcileBoardCues(line, [cue("[sighs] Every month"), cue("ten years, [whispers] it grows")])!;
    expect(fixed.map(item => item.phrase)).toEqual(["Every month", "ten years, it grows"]);
    expect(valid(line, fixed)).toBe(true);
  });

  it("sorts cues into spoken order and keeps each subject with its phrase", () => {
    const fixed = reconcileBoardCues(line, [cue("a tall tree", "tree"), cue("the jar", "jar"), cue("a small seed", "seed")])!;
    expect(fixed.map(item => item.subject)).toEqual(["seed", "jar", "tree"]);
    expect(valid(line, fixed)).toBe(true);
  });

  it("trims overlapping cues", () => {
    const fixed = reconcileBoardCues(line, [cue("a small seed of savings"), cue("seed of savings goes into the jar")])!;
    expect(fixed).toHaveLength(2);
    expect(valid(line, fixed)).toBe(true);
  });

  it("snaps a paraphrased cue to the words it shares with the narration", () => {
    const fixed = reconcileBoardCues(line, [cue("a tiny seed of savings"), cue("becomes a tall tree")])!;
    expect(fixed.map(item => item.phrase)).toEqual(["seed of savings", "a tall tree"]);
  });

  it("shares the narration evenly when cues match nothing", () => {
    const fixed = reconcileBoardCues(line, [cue("piggy bank", "bank"), cue("rocket launch", "rocket"), cue("gold coins", "coins")])!;
    expect(fixed.map(item => item.subject)).toEqual(["bank", "rocket", "coins"]);
    expect(valid(line, fixed)).toBe(true);
  });

  it("always yields a plan the validator accepts", () => {
    const messy = [cue("a tall tree"), cue("nothing spoken here"), cue("[pause] the jar"), cue("a small seed"), cue("a small seed")];
    expect(valid(line, reconcileBoardCues(line, messy)!)).toBe(true);
    expect(valid("Save.", reconcileBoardCues("Save.", [cue("spend"), cue("invest")])!)).toBe(true);
    expect(reconcileBoardCues("[sighs]", [cue("anything")])).toBeUndefined();
  });
});

it("re-quotes an exact cue that a paraphrased neighbour partly claimed", () => {
  const line = "The red kite climbs above the old stone bridge at dawn.";
  const cues = [{ phrase: "above the old stone bridge" }, { phrase: "a kite climbs above the old tower" }];
  const fixed = reconcileBoardCues(line, cues)!;
  const words = spokenTokens(line);
  let cursor = 0;
  for (const item of fixed) {
    const match = findCue(words, item.phrase, cursor);
    expect(match).toBeTruthy();
    cursor = match!.after;
  }
});
