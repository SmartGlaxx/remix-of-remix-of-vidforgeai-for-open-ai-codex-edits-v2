export interface BoardCue {
  phrase: string;
  subject: string;
  focus: [number, number];
}

export interface NarrationWord {
  word: string;
  start: number;
  end: number;
}

export const cueTokens = (text: string) => text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

export function findCue(tokens: string[], phrase: string, from = 0) {
  const query = cueTokens(phrase);
  if (!query.length) return;
  for (let i = from; i <= tokens.length - query.length; i++) {
    if (query.every((word, j) => word === tokens[i + j])) return { first: i, after: i + query.length };
  }
}

// Use the supplied speech alignment without changing provider wording or timing.
export function alignedWords(value: unknown): NarrationWord[] {
  if (!value || typeof value !== "object") return [];
  const { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } = value as Record<string, unknown>;
  if (!Array.isArray(characters) || !Array.isArray(starts) || !Array.isArray(ends) ||
      starts.length !== characters.length || ends.length !== characters.length ||
      characters.some(char => typeof char !== "string" || !char.length)) return [];
  const text = characters.join("");
  const offsets: number[] = [];
  for (const [index, char] of characters.entries()) {
    for (let i = 0; i < char.length; i++) offsets.push(index);
  }
  const words: NarrationWord[] = [];
  for (const token of text.matchAll(/\[[^\]]*\]|<[^>]*>|[^\s[<]+/gu)) {
    const word = token[0];
    if (word.startsWith("[") || word.startsWith("<") || !cueTokens(word).length) continue;
    const start = starts[offsets[token.index!]], end = ends[offsets[token.index! + word.length - 1]];
    if (typeof start === "number" && typeof end === "number" && Number.isFinite(start) && Number.isFinite(end) &&
        start >= 0 && end > start) words.push({ word, start, end });
  }
  return words;
}
