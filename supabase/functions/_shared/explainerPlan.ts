import type { ResearchNote } from "./briefResearch.ts";
import type { MonetizationPlatform } from "./monetizationPlatforms.ts";
import type { HookCandidate, HookPlan, HookProgress, RetentionPlan } from "./hookIntelligence.ts";
import { countSpokenWords, maskPerformanceTags, stripPerformanceTags } from "./narrationPerformance.ts";

export const explainerPassageLimit = 3000;
export const narrationMaxCharacters = 80_000;
export const maxChapterWords = 1000;
export const maxChapterCharacters = 15_000;

export const targetNarrationWords = (seconds: number) => Math.round(seconds * 135 / 60);

export type VoiceManifest = {
  persona: string; tone: string; rhythm: string; vocabulary: string[]; avoid: string[];
};
export type ChapterOutline = {
  title: string; beats: string[]; transition: string; scenes: number; targetWords: number;
};
export type StoryOutline = {
  openingHook?: HookCandidate; retention?: RetentionPlan;
  hook: string; takeaway: string; targetWords: number; voice: VoiceManifest; chapters: ChapterOutline[];
};
export type SpokenChapter = { text: string; summary: string; openingStrategy: string };
export type ChapterDraft = { outline: StoryOutline; chapters: SpokenChapter[]; warnings?: string[]; narration?: never };
export type NarrationDraft = { narration: string; outline?: never; chapters?: never; warnings?: string[] };
type PendingStory = { narration?: never; outline?: never; chapters?: never; warnings?: string[] };
export type StoryDraft = (ChapterDraft | NarrationDraft | PendingStory) & {
  researchNotes?: ResearchNote[];
  narrationMode?: "full_scope";
  fullScopeNarration?: string;
  fullScopeRemainder?: string;
  hookPlan?: HookPlan; hookProgress?: HookProgress; sceneCount?: number; monetizationPlatform?: MonetizationPlatform; conceptEnds?: number[][];
};

export function narrationFromScenes(scenes: { line: string; narrationLead?: string }[]) {
  return scenes.map((scene, i) => (i ? scene.narrationLead ?? " " : "") + scene.line).join("");
}

export function chapterBudget(sceneCount: number, seconds: number) {
  const totalWords = targetNarrationWords(seconds);
  const chapters = Math.max(1, Math.min(sceneCount, Math.ceil(totalWords / maxChapterWords)));
  return Array.from({ length: chapters }, (_, i) => ({
    scenes: Math.floor((i + 1) * sceneCount / chapters) - Math.floor(i * sceneCount / chapters),
    targetWords: Math.round((i + 1) * totalWords / chapters) - Math.round(i * totalWords / chapters),
  }));
}

const Segmenter = (Intl as typeof Intl & { Segmenter?: new (locale: undefined, options: { granularity: "sentence" | "word" }) => {
  segment: (value: string) => Iterable<{ segment: string }>;
} }).Segmenter;
const wordSegmenter = Segmenter && new Segmenter(undefined, { granularity: "word" });

export function sentences(text: string) {
  const masked = maskPerformanceTags(text);
  const segments = Segmenter
    ? Array.from(new Segmenter(undefined, { granularity: "sentence" }).segment(masked), span => span.segment)
    : masked.split(/(?<=[.!?。！？])(?=\s)/u);
  let end = 0, start = 0;
  const spans = segments.map((segment, i) => {
    const spokenEnd = end + segment.trimEnd().length;
    end += segment.length;
    // A bracketed delivery cue immediately before the next sentence belongs to it.
    // Leave a timed break with the preceding sentence.
    const cue = i < segments.length - 1 ? text.slice(spokenEnd, end).indexOf("[") : -1;
    const boundary = cue === -1 ? end : spokenEnd + cue;
    const span = text.slice(start, boundary);
    start = boundary;
    return span;
  });
  const result: string[] = [];
  let lead = "";
  for (const span of spans) {
    if (!span.trim() && !lead && result.length) {
      result[result.length - 1] += span;
      continue;
    }
    lead += span;
    // Segmenter can stop after initials and common honorifics.
    if (/(?:\b(?:Mr|Mrs|Ms|Dr|Prof|St)|\b\p{Lu})\.\s*$/u.test(stripPerformanceTags(span))) continue;
    result.push(lead);
    lead = "";
  }
  if (lead) result.push(lead);
  return result;
}

export function narrationSceneCount(text: string, target: number) {
  return Math.max(1, Math.min(target, sentences(text).filter(sentence => countSpokenWords(sentence) > 0).length));
}

export function savedNarrationSceneCount(value: unknown, budget: number) {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= budget ? value : undefined;
}

export function conceptTarget(text:string, budget:number) {
  const spans = sentences(text);
  const minimum = Math.max(1,Math.ceil(spans.length/7));
  const maximum = Math.max(1,Math.min(budget,Math.floor(spans.length/2)));
  return Math.max(minimum,Math.min(maximum,Math.round(countSpokenWords(text)/54)));
}

export function conceptLines(spans:string[], ends:number[], expected:number) {
  if (ends.length !== expected || ends.at(-1) !== spans.length) return;
  const lines: string[] = [];
  let start = 0;
  for (const end of ends) {
    const size = end-start;
    if (!Number.isInteger(end) || size > 7 || size < (spans.length === 1 ? 1 : 2)) return;
    const line = spans.slice(start,end).join("").trim();
    if (!countSpokenWords(line) || line.length > 1000) return;
    lines.push(line);
    start=end;
  }
  return lines;
}

function words(text: string) {
  const spoken = stripPerformanceTags(text).normalize("NFC").toLowerCase();
  const segments = wordSegmenter ? Array.from(wordSegmenter.segment(spoken), span => span.segment) : [spoken];
  return segments.flatMap(segment => segment.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? []);
}
const opening = (text: string) => words(text).slice(0, 6).join(" ");

export function chapterContinuity(previous: SpokenChapter[]) {
  const last = previous.at(-1);
  const tail = last ? sentences(last.text).slice(-2) : [];
  if (tail.join("").length > 720) tail.shift();
  return {
    previousEnding: tail.join("").trim(),
    covered: last?.summary ?? "",
    openings: previous.map(chapter => ({ strategy: chapter.openingStrategy, words: opening(chapter.text) })),
  };
}

export function lockedVoicePrefix(voice: VoiceManifest) {
  const { persona, tone, rhythm, vocabulary, avoid } = voice;
  return "Write one continuous spoken manuscript in this locked voice. Keep the voice in every chapter.\n"
    + JSON.stringify({ persona, tone, rhythm, vocabulary, avoid });
}

// Pick complete sentence spans with roughly even reading times. The visual
// model receives these slices and never gets to invent the transcript.
export function sceneSlices(text: string, count: number): string[] {
  const spans = sentences(text);
  const target = countSpokenWords(text) / count;
  const costs = Array.from({ length: count + 1 }, () => Array<number>(spans.length + 1).fill(Infinity));
  const choices = costs.map(row => row.map(() => -1));
  costs[0][0] = 0;
  for (let scene = 1; scene <= count; scene++) {
    for (let end = scene; end <= spans.length - count + scene; end++) {
      let line = "";
      for (let start = end - 1; start >= scene - 1; start--) {
        line = spans[start] + line;
        const trimmed = line.trim();
        if (trimmed.length > 600) break;
        const size = countSpokenWords(trimmed);
        if (!size) continue;
        const cost = costs[scene - 1][start] + (size - target) ** 2;
        if (cost < costs[scene][end]) {
          costs[scene][end] = cost;
          choices[scene][end] = start;
        }
      }
    }
  }
  if (!Number.isFinite(costs[count][spans.length])) {
    throw new Error("The narration could not be divided at sentence breaks. Shorten very long sentences and try planning scenes again.");
  }
  const lines: string[] = [];
  let end = spans.length;
  for (let scene = count; scene > 0; scene--) {
    const start = choices[scene][end];
    lines.unshift(spans.slice(start, end).join("").trim());
    end = start;
  }
  return lines;
}

export const chapterFeedbackKinds = ["repeated_opening", "repeated_sentence", "repeated_passage_opening"] as const;
export type ChapterFeedback = { kind: typeof chapterFeedbackKinds[number]; examples: string[] };
type ChapterIssue = { severity: "hard"; message: string } | (ChapterFeedback & { severity: "soft"; message: string });

export function chapterIssues(chapter: SpokenChapter | undefined, prior: SpokenChapter[], slots?: number): ChapterIssue[] {
  if (!chapter?.text || !countSpokenWords(chapter.text)) {
    return [{ severity: "hard", message: "The writer returned an incomplete chapter." }];
  }

  const issues: ChapterIssue[] = [];
  let lines: string[] = [];
  try { if (slots !== undefined) lines = sceneSlices(chapter.text, slots); }
  catch (error) { issues.push({ severity: "hard", message: (error as Error).message }); }
  const intro = opening(chapter.text);
  if (intro.split(" ").length === 6 && prior.some(earlier => opening(earlier.text) === intro)) {
    issues.push({ severity: "soft", kind: "repeated_opening", message: "The chapter repeats an earlier opening.",
      examples: [sentences(chapter.text)[0].trim()] });
  }
  const seen = new Set(prior.flatMap(earlier => sentences(earlier.text)).map(sentence => words(sentence).join(" ")));
  const repeats: string[] = [];
  for (const sentence of sentences(chapter.text)) {
    const normalized = words(sentence);
    if (normalized.length < 9) continue;
    const key = normalized.join(" ");
    if (seen.has(key)) repeats.push(sentence.trim());
    seen.add(key);
  }
  if (repeats.length) {
    issues.push({ severity: "soft", kind: "repeated_sentence",
      message: "The chapter repeats an explanation already present in the manuscript.", examples: repeats });
  }
  const passageOpenings = lines.slice(1).flatMap((line, i) => {
    const phrase = opening(line);
    return phrase.split(" ").length === 6 && phrase === opening(lines[i]) ? [sentences(line)[0].trim()] : [];
  });
  if (passageOpenings.length) {
    issues.push({ severity: "soft", kind: "repeated_passage_opening",
      message: "Consecutive passages start with the same phrasing.", examples: passageOpenings });
  }
  return issues;
}

export function chapterProblems(chapter: SpokenChapter, prior: SpokenChapter[], slots?: number) {
  return chapterIssues(chapter, prior, slots).map(issue => issue.message);
}

export function storyWarnings(outline: StoryOutline, chapters: SpokenChapter[]) {
  const total = chapters.reduce((sum, chapter) => sum + countSpokenWords(chapter.text), 0);
  const warnings: string[] = [];
  if (Math.abs(total - outline.targetWords) > outline.targetWords * .25) {
    warnings.push(`The read is ${total} words against an outline target of about ${outline.targetWords}.`);
  }
  for (let i = 1; i < chapters.length; i++) {
    const tail = new Set(words(chapterContinuity(chapters.slice(0, i)).previousEnding).filter(word => word.length > 5));
    const first = words(sentences(chapters[i].text)[0] ?? "").filter(word => word.length > 5);
    if (tail.size >= 3 && first.length >= 3 && !first.some(word => tail.has(word))) {
      warnings.push(`Review the transition into ${outline.chapters[i].title} for a possible topic jump.`);
    }
  }
  return warnings;
}
