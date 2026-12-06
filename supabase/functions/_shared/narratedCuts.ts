// Prefer sentence endings near each time boundary. Long sentences still split
// on a word boundary, keeping the complete script in its original order.
export function spokenBeats(text: string, count: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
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
  const figures = line.match(/(?:[$£€])?\d[\d,]*(?:\.\d+)?%?/g);
  return { words: Math.max(1, line.trim().split(/\s+/).filter(Boolean).length),
    figure: figures?.at(-1)?.slice(0, 18) };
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
