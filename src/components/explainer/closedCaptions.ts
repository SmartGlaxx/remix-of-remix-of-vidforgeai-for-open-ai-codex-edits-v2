/** Closed captions: timed lines a viewer can switch on or off in the player, also saved as an SRT file. */
export type CaptionCue = { start: number; end: number; text: string };

const MAX_WORDS = 10;
const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);

/** A long line becomes several short captions that share its time by word count. */
function split(cue: CaptionCue): CaptionCue[] {
  const all = words(cue.text);
  if (all.length <= MAX_WORDS) return [{ ...cue, text: all.join(" ") }];
  const size = Math.ceil(all.length / Math.ceil(all.length / MAX_WORDS));
  const out: CaptionCue[] = [];
  let at = cue.start;
  for (let i = 0; i < all.length; i += size) {
    const chunk = all.slice(i, i + size);
    const end = i + size >= all.length ? cue.end : at + ((cue.end - cue.start) * chunk.length) / all.length;
    out.push({ start: at, end, text: chunk.join(" ") });
    at = end;
  }
  return out;
}

/** Lines that play one after another, each with a known length. A line repeated by the next shot stays on screen. */
export function timedCues(parts: { text: string; seconds: number }[]): CaptionCue[] {
  const merged: CaptionCue[] = [];
  let at = 0;
  for (const part of parts) {
    const end = at + Math.max(0, part.seconds);
    const text = part.text.trim();
    const last = merged[merged.length - 1];
    if (text && last && last.text === text && last.end === at) last.end = end;
    else if (text && end > at) merged.push({ start: at, end, text });
    at = end;
  }
  return merged.flatMap(split);
}

/** Lines spoken across one recording of known length: each gets time in proportion to its words. */
export function spreadCues(lines: string[], totalSeconds: number): CaptionCue[] {
  const unique = lines.map((line) => line.trim()).filter((line, i, all) => line && line !== all[i - 1]);
  const total = unique.reduce((sum, line) => sum + words(line).length, 0);
  if (!total || !(totalSeconds > 0)) return [];
  return timedCues(unique.map((text) => ({ text, seconds: (totalSeconds * words(text).length) / total })));
}

function stamp(seconds: number, separator: string) {
  const ms = Math.round(seconds * 1000);
  const pad = (n: number, length = 2) => String(n).padStart(length, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}${separator}${pad(ms % 1000, 3)}`;
}
export const toSrt = (cues: CaptionCue[]) => cues.map((c, i) => `${i + 1}\n${stamp(c.start, ",")} --> ${stamp(c.end, ",")}\n${c.text}\n`).join("\n");
export const toVtt = (cues: CaptionCue[]) => "WEBVTT\n\n" + cues.map((c) => `${stamp(c.start, ".")} --> ${stamp(c.end, ".")}\n${c.text}\n`).join("\n");
