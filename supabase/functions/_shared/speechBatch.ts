export const speechBatchCharacters = 10_000;
export const defaultSpeechModel = "eleven_v4";

/** Preserve every character; prefer a nearby paragraph, then sentence or word break. */
export function splitSpeech(text: string, limit = speechBatchCharacters): string[] {
  if (!Number.isInteger(limit) || limit < 1) throw new Error("Invalid speech batch size.");
  const parts: string[] = [];
  while (text.length > limit) {
    const window = text.slice(0, limit);
    const floor = Math.floor(limit * .7);
    const lastEnd = (pattern: RegExp) => {
      let end = 0;
      for (const match of window.matchAll(pattern)) end = match.index! + match[0].length;
      return end >= floor ? end : 0;
    };
    let end = lastEnd(/\r?\n\s*\r?\n/g) || lastEnd(/[.!?]["'”’)]*\s+/g) || lastEnd(/\s+/g);
    if (!end) {
      for (const match of window.matchAll(/\s+/g)) end = match.index! + match[0].length;
    }
    if (!end) throw new Error("A single word or performance cue is too long for a speech batch.");
    // Never cut inside a bracketed cue or SSML tag.
    const prefix = text.slice(0, end);
    const cue = Math.max(prefix.lastIndexOf("["), prefix.lastIndexOf("<"));
    if (cue > Math.max(prefix.lastIndexOf("]"), prefix.lastIndexOf(">"))) end = cue;
    if (!end || !text.slice(0, end).trim()) throw new Error("A single performance cue is too long for a speech batch.");
    parts.push(text.slice(0, end));
    text = text.slice(end);
  }
  if (text.length) parts.push(text);
  return parts;
}

export function joinSpeechWavs(parts: Uint8Array[]): { bytes: Uint8Array; durations: number[] } {
  if (!parts.length) throw new Error("No audio parts to assemble.");
  let rate = 0, channels = 0, bits = 0;
  const pcm: Uint8Array[] = [];
  const durations: number[] = [];
  const decoder = new TextDecoder();
  for (const part of parts) {
    const view = new DataView(part.buffer, part.byteOffset, part.byteLength);
    if (part.length < 44 || decoder.decode(part.slice(0, 4)) !== "RIFF" || decoder.decode(part.slice(8, 12)) !== "WAVE") throw new Error("Invalid WAV audio part.");
    let format: { rate: number; channels: number; bits: number } | undefined;
    let data: Uint8Array | undefined;
    for (let offset = 12; offset + 8 <= part.length;) {
      const tag = decoder.decode(part.slice(offset, offset + 4));
      const size = view.getUint32(offset + 4, true);
      if (offset + 8 + size > part.length) throw new Error("Truncated WAV audio part.");
      if (tag === "fmt " && size >= 16) {
        if (view.getUint16(offset + 8, true) !== 1) throw new Error("Expected PCM audio.");
        format = { channels: view.getUint16(offset + 10, true), rate: view.getUint32(offset + 12, true), bits: view.getUint16(offset + 22, true) };
      }
      if (tag === "data") data = part.subarray(offset + 8, offset + 8 + size);
      offset += 8 + size + size % 2;
    }
    if (!format || !data?.length || format.bits !== 16 || !format.rate || !format.channels) throw new Error("Invalid PCM audio part.");
    if (rate && (rate !== format.rate || channels !== format.channels || bits !== format.bits)) throw new Error("Audio parts have different formats.");
    ({ rate, channels, bits } = format);
    if (data.length % (channels * 2)) throw new Error("Incomplete PCM sample.");
    pcm.push(data);
    durations.push(data.length / (rate * channels * 2));
  }
  const size = pcm.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(44 + size);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  tag(0, "RIFF"); view.setUint32(4, size + 36, true); tag(8, "WAVE"); tag(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true); view.setUint16(34, bits, true); tag(36, "data"); view.setUint32(40, size, true);
  let offset = 44;
  for (const part of pcm) { bytes.set(part, offset); offset += part.length; }
  return { bytes, durations };
}
