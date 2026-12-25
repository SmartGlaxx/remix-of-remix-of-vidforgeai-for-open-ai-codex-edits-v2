import { cueTokens, spokenTokens } from "../supabase/functions/_shared/whiteboardCues.ts";
import { whiteboardFps } from "../src/components/explainer/whiteboardTiming.mjs";

import { explainerPassageLimit } from "../supabase/functions/_shared/explainerPlan.ts";
const needsPassage = scene => !!scene && !scene.saved && !scene.audio && !scene.voiceParts?.length &&
  !scene.job_id && scene.direction?.sound !== "silence" && !!spokenTokens(scene.line ?? "").length;

export function narrationPassages(scenes, voiceKey) {
  const groups = [];
  let current;
  for (const [index, scene] of scenes.entries()) {
    if (!needsPassage(scene)) { current = undefined; continue; }
    const key = JSON.stringify([scene.chapterIndex ?? 0, scene.passageIndex ?? 0, voiceKey(scene)]);
    const line = scene.line.trim();
    const separator = /^\s{1,32}$/.test(scene.narrationLead ?? "") ? scene.narrationLead : " ";
    if (!current || current.key !== key || current.text.length + line.length + separator.length > explainerPassageLimit) {
      current = { key, text: line, indices: [index], lines: [line] };
      groups.push(current);
    } else {
      current.indices.push(index);
      current.lines.push(line);
      current.text += separator + line;
    }
  }
  return groups;
}

export function passageSegments(lines, alignment) {
  const actual = alignment.flatMap(word => cueTokens(word.word).map(token => ({ ...word, token })));
  const tokens = lines.map(spokenTokens);
  const expected = tokens.flat();
  if (expected.length !== actual.length || !expected.every((token, i) => token === actual[i].token) ||
      actual.some((word, i) => !Number.isFinite(word.start) || !Number.isFinite(word.end) ||
        word.end <= word.start || word.start < (actual[i - 1]?.start ?? 0))) {
    throw new Error("The recorded passage is saved, but its word timing does not match the manuscript.");
  }
  let cursor = 0, start = 0;
  return tokens.map((line, i) => {
    const words = actual.slice(cursor, cursor + line.length);
    cursor += line.length;
    const last = words.at(-1), next = actual[cursor];
    if (!last) throw new Error("A narrated scene is missing word timing.");
    if (next && next.start < last.end) throw new Error("The recorded passage has overlapping scene boundaries.");
    // Give both parts of a recorded pause their true duration, with no inserted
    // silence or lost audio. The final scene runs to the end of the recording.
    let end = null;
    if (next) {
      const middle = (last.end + next.start) / 2;
      const frameBoundary = Math.round(middle * whiteboardFps) / whiteboardFps;
      end = frameBoundary >= last.end && frameBoundary <= next.start ? frameBoundary : middle;
    }
    const timestamps = words.filter((word, j) => !j || words[j - 1].start !== word.start || words[j - 1].end !== word.end)
      .map(word => ({ word: word.word, start: word.start - start, end: word.end - start }));
    const segment = { audio_start: start, audio_end: end, wordTimings: timestamps };
    if (i < tokens.length - 1) start = end;
    return segment;
  });
}

export async function prepareNarrationPassages({ scenes, voiceKey, speech, saveScene, operation }) {
  async function assign(receipt) {
    const segments = passageSegments(receipt.lines, receipt.wordTimings);
    for (const [offset, index] of receipt.indices.entries()) {
      const scene = scenes[index];
      if (!needsPassage(scene)) continue;
      if (scene.line.trim() !== receipt.lines[offset]) throw new Error("A saved narration passage no longer matches its scene.");
      const patch = { ...segments[offset], audio: receipt.audio, passage_audio: receipt.audio };
      await saveScene(index, patch);
      Object.assign(scene, patch);
    }
  }

  // Receipts survive a crash between writing a paid asset and saving each slice.
  for (const scene of scenes) {
    const receipt = scene.passageRecording;
    if (receipt?.indices?.some(index => needsPassage(scenes[index]))) await assign(receipt);
  }
  for (const group of narrationPassages(scenes, voiceKey)) {
    const index = group.indices[0];
    const label = `Narration passage for scenes ${index + 1}–${group.indices.at(-1) + 1}`;
    const result = await operation(label, () => speech({ line: group.text }, scenes[index], true));
    if (!result.audio_url) throw new Error("No audio was returned for the narration passage.");
    const receipt = {
      indices: group.indices, lines: group.lines, audio: result.audio_url,
      wordTimings: Array.isArray(result.wordTimings) ? result.wordTimings : [],
    };
    await saveScene(index, { passageRecording: receipt }, { operation: null });
    scenes[index].passageRecording = receipt;
    await assign(receipt);
  }
}
