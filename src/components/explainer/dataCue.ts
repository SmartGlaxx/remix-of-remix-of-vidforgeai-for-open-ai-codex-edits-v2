import { cueTokens, findCue, type NarrationWord } from "../../../supabase/functions/_shared/whiteboardCues";
import { clamp01 } from "./chartMath";

type Window = { start: number; end: number };
const stamp = (value: string) => {
  const [hours, minutes, seconds] = value.replace(",", ".").split(":").map(Number);
  return hours * 3600 + minutes * 60 + seconds;
};

function subtitleWords(srt: string): NarrationWord[] {
  return srt.trim().split(/\r?\n\s*\r?\n/).flatMap(block => {
    const match = block.match(/(\d+:\d+:\d+[,.]\d+)\s+-->\s+(\d+:\d+:\d+[,.]\d+)[^\r\n]*\r?\n([\s\S]*)/);
    if (!match) return [];
    return cueTokens(match[3].replace(/<[^>]*>/g, "")).map(word => ({ word, start: stamp(match[1]), end: stamp(match[2]) }));
  });
}

export function dataCueWindow(phrase: string, words: NarrationWord[] = [], srt = ""): Window | undefined {
  // Prefer word-level envelopes. A phrase-level SRT cue provides its own
  // whole envelope, so its words share the same start and end.
  for (const source of [words, subtitleWords(srt)]) {
    const timed = source.flatMap(({ word, start, end }) =>
      Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start
        ? cueTokens(word).map(token => ({ token, start, end })) : []);
    const match = findCue(timed.map(word => word.token), phrase);
    if (match) {
      const start = timed[match.first].start, end = timed[match.after - 1].end;
      if (end > start) return { start, end };
    }
  }
}

export function dataCueSeconds(srt: string, phrase: string) {
  return dataCueWindow(phrase, [], srt)?.start;
}

export const dataChartHold = 1.5;
const preroll = .4;
const minimumTween = .06;

export function planDataCue({ line, phrase, speech, audio, words, srt, split, continuesFrom = false, continuesInto = false }: {
  line: string; phrase: string; speech: number; audio: number; words?: NarrationWord[]; srt?: string;
  split?: { start: number; line: string; duration: number };
  continuesFrom?: boolean; continuesInto?: boolean;
}) {
  const tokens = cueTokens(line);
  const estimated = findCue(tokens, phrase);
  const lastPart = split && findCue(cueTokens(split.line), phrase);
  const exact = dataCueWindow(phrase, words, srt);
  const usable = exact && exact.start < speech;
  const raw = usable ? exact : lastPart && split ? {
    start: split.start,
    end: split.start + split.duration * lastPart.after / Math.max(1, cueTokens(split.line).length),
  } : estimated ? {
    start: speech * estimated.first / Math.max(1, tokens.length),
    end: speech * estimated.after / Math.max(1, tokens.length),
  } : { start: 0, end: speech };
  const start = usable ? raw.start : Math.min(Math.max(0, speech - minimumTween), Math.max(0, raw.start));
  const end = usable ? Math.min(speech, raw.end) : Math.max(start + minimumTween, Math.min(speech, raw.end));
  // An opening cue still gets a full 400 ms visual setup. Shift its audio,
  // subtitles and cue clock together rather than shortening the anticipation.
  const audioOffset = continuesFrom ? 0 : Math.max(0, preroll - start);
  const cueStart = start + audioOffset, cueEnd = end + audioOffset, speechEnd = speech + audioOffset;
  const holdEnd = Math.max(audio + audioOffset, Math.max(speechEnd, cueEnd) + (continuesInto ? 0 : dataChartHold));
  return { setupStart: cueStart - preroll, cueStart, cueEnd, audioOffset, speechEnd,
    duration: Math.ceil(holdEnd * 30 - 1e-9) / 30 };
}

export function dataFrame(timeline: ReturnType<typeof planDataCue>, seconds: number) {
  return {
    setup: clamp01((seconds - timeline.setupStart) / preroll),
    progress: clamp01((seconds - timeline.cueStart) / (timeline.cueEnd - timeline.cueStart)),
    elapsed: seconds - timeline.cueStart,
    seconds: timeline.cueEnd - timeline.cueStart,
    effectEnd: Math.max(timeline.cueEnd, timeline.speechEnd) - timeline.cueStart,
  };
}
