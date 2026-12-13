import { countSpokenWords, narrationTokens, stripPerformanceTags } from "./narrationPerformance.ts";
// Prefer sentence endings near each time boundary. Long sentences still split
// on a word boundary, keeping the complete script in its original order.
export function spokenBeats(text: string, count: number): string[] {
  const words = narrationTokens(text);
  let start = 0;
  return Array.from({ length: count }, (_, i) => {
    let end = words.length;
    if (i + 1 < count) {
      const size = (words.length - start) / (count - i);
      const goal = start + size;
      end = Math.min(words.length, Math.round(goal));
      let distance = Infinity;
      for (let j = start + 1; j < words.length; j++) {
        const gap = Math.abs(j - goal);
        if (gap <= size * 0.45 && gap < distance && /[.!?]["'”’)]?$/.test(words[j - 1])) {
          end = j;
          distance = gap;
        }
      }
    }
    const line = words.slice(start, end).join(" ");
    start = end;
    return line;
  });
}

export function narrationCue(line: string) {
  const figures = stripPerformanceTags(line).match(/(?:[$£€])?\d[\d,]*(?:\.\d+)?%?/g);
  return { words: Math.max(1, countSpokenWords(line)),
    figure: figures?.at(-1)?.slice(0, 18) };
}

export const NARRATION_FPS = 24;

// This saved timeline is authoritative for both Mixed shot selection and export.
// Frames avoid independent rounding decisions in the browser and stitching worker.
export function narrationFramePlan(lines: string[], seconds: number): number[] {
  const frames = Math.round(seconds * NARRATION_FPS);
  if (!lines.length || !Number.isFinite(seconds) || frames < lines.length) {
    throw new Error("Chapter narration is too short for its shots");
  }
  const weights = lines.map(line => narrationCue(line).words);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const edges = [0];
  let spoken = 0;
  for (const [index, weight] of weights.slice(0, -1).entries()) {
    spoken += weight;
    const target = Math.round(frames * spoken / total);
    const low = edges[index] + 1;
    const high = frames - (lines.length - index - 1);
    edges.push(Math.min(high, Math.max(low, target)));
  }
  edges.push(frames);
  return lines.map((_, index) => edges[index + 1] - edges[index]);
}

export function recordedSeconds(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  const tag = (offset: number) => String.fromCharCode(...new Uint8Array(bytes, offset, 4));
  if (bytes.byteLength >= 44 && tag(0) === "RIFF" && tag(8) === "WAVE") {
    let byteRate = 0;
    for (let pos = 12; pos + 8 <= bytes.byteLength;) {
      const length = view.getUint32(pos + 4, true);
      if (tag(pos) === "fmt " && length >= 16 && pos + 24 <= bytes.byteLength) byteRate = view.getUint32(pos + 16, true);
      if (tag(pos) === "data" && byteRate) {
        const size = Math.min(length, bytes.byteLength - pos - 8);
        if (size) return size / byteRate;
      }
      pos += 8 + length + (length % 2);
    }
  }
  throw new Error("The narrator returned an unreadable WAV recording.");
}

// Slice saved PCM/float WAV audio on sample boundaries. This copies bytes only,
// preserving the original narrator's voice and delivery without another TTS call.
export function sliceNarrationWav(bytes: ArrayBuffer, startSeconds: number, endSeconds: number) {
  const view = new DataView(bytes);
  const input = new Uint8Array(bytes);
  const tag = (offset: number) => String.fromCharCode(...input.subarray(offset, offset + 4));
  if (bytes.byteLength < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE" ||
      !Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || startSeconds < 0 || endSeconds <= startSeconds)
    throw new Error("Cannot split the saved narration.");
  let rate = 0, alignment = 0;
  for (let pos = 12; pos + 8 <= bytes.byteLength;) {
    const length = view.getUint32(pos + 4, true);
    if (tag(pos) === "fmt " && length >= 16 && pos + 24 <= bytes.byteLength) {
      const format = view.getUint16(pos + 8, true);
      if (![1, 3, 65534].includes(format)) throw new Error("Narration must use uncompressed WAV audio.");
      rate = view.getUint32(pos + 12, true);
      alignment = view.getUint16(pos + 20, true);
    }
    if (tag(pos) === "data" && rate && alignment) {
      const available = Math.floor(Math.min(length, bytes.byteLength - pos - 8) / alignment);
      const first = Math.min(available, Math.round(startSeconds * rate));
      const last = Math.min(available, Math.round(endSeconds * rate));
      if (last <= first) throw new Error("A scene has no saved narration samples.");
      const size = (last - first) * alignment;
      const output = new Uint8Array(pos + 8 + size + size % 2);
      output.set(input.subarray(0, pos + 8));
      output.set(input.subarray(pos + 8 + first * alignment, pos + 8 + last * alignment), pos + 8);
      const header = new DataView(output.buffer);
      header.setUint32(4, output.length - 8, true);
      header.setUint32(pos + 4, size, true);
      return output;
    }
    pos += 8 + length + length % 2;
  }
  throw new Error("The saved narration has no readable audio samples.");
}

// A silent visual beat still needs an audio clock when assembling a narrated scene.
export function silentWav(seconds: number) {
  const sampleRate = 24_000;
  const dataSize = Math.round(Math.max(1, Math.min(seconds, 10)) * sampleRate) * 2;
  const bytes = new ArrayBuffer(44 + dataSize);
  const view = new DataView(bytes);
  for (const [offset, tag] of [[0, "RIFF"], [8, "WAVE"], [12, "fmt "], [36, "data"]] as const) {
    new Uint8Array(bytes, offset, 4).set(Array.from(tag, char => char.charCodeAt(0)));
  }
  view.setUint32(4, 36 + dataSize, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, dataSize, true);
  return bytes;
}
