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

// Voice tags such as [sighs] or <break time="0.8s" /> are performed, not spoken,
// so they never count as cue words. Masking keeps character offsets intact.
const maskTags = (text: string) => text.replace(/\[[^\]]*\]|<[^>]*>/g, tag => " ".repeat(tag.length));

export const spokenTokens = (text: string) => cueTokens(maskTags(text));

interface Span { first: number; after: number }

/**
 * Make a scene's drawing cues quote its narration in spoken order without overlap.
 * Exact quotes are kept; paraphrased cues snap to their closest spoken words;
 * anything left shares the unclaimed narration evenly. Returns undefined when the
 * line has no spoken words to anchor a cue.
 */
export function reconcileBoardCues<T extends { phrase: string }>(line: string, cues: T[]): T[] | undefined {
  const masked = maskTags(line);
  const words = [...masked.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].flatMap(match =>
    cueTokens(match[0]).map(token => ({ token, from: match.index!, to: match.index! + match[0].length })));
  const tokens = words.map(word => word.token);
  if (!tokens.length || !cues.length) return undefined;

  let cursor = 0;
  if (cues.every(cue => {
    const match = /[[<]/.test(cue.phrase) ? undefined : findCue(tokens, cue.phrase, cursor);
    if (match) cursor = match.after;
    return match;
  })) return cues;

  const taken: Span[] = [];
  const free = (span: Span) => taken.every(other => span.after <= other.first || span.first >= other.after);
  const located = cues.map(cue => {
    const query = spokenTokens(cue.phrase);
    let span: Span | undefined;
    for (let from = 0; query.length && !span; ) {
      const match = findCue(tokens, query.join(" "), from);
      if (!match) break;
      if (free(match)) span = match;
      from = match.first + 1;
    }
    if (span) taken.push(span);
    return { cue, query, span, exact: !!span };
  });
  // Paraphrased cues: snap to the longest run of words they share with the narration.
  for (const item of located) {
    if (item.span || !item.query.length) continue;
    let best: Span | undefined;
    for (let i = 0; i < tokens.length; i++) for (let j = 0; j < item.query.length; j++) {
      let run = 0;
      while (i + run < tokens.length && j + run < item.query.length && tokens[i + run] === item.query[j + run]) run++;
      if (run > (best ? best.after - best.first : 0)) best = { first: i, after: i + run };
    }
    if (best && (best.after - best.first > 1 || tokens[best.first].length > 3)) item.span = best;
  }

  // Spoken order: placed cues by position, each unplaced cue after its original predecessor.
  const order = located.filter(item => item.span).sort((a, b) => a.span!.first - b.span!.first);
  located.forEach((item, index) => {
    if (item.span) return;
    const before = located.slice(0, index).reverse().find(other => order.includes(other));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, item);
  });
  let end = 0;
  for (const item of order) {
    if (!item.span) continue;
    const first = Math.max(item.span.first, end);
    if (first !== item.span.first) item.exact = false;
    item.span = first < item.span.after ? { first, after: item.span.after } : undefined;
    if (item.span) end = item.span.after;
  }
  // Share each stretch of unclaimed narration among the cues still without words.
  for (let i = 0; i < order.length; ) {
    if (order[i].span) { i++; continue; }
    let j = i;
    while (j < order.length && !order[j].span) j++;
    const start = i ? order[i - 1].span!.after : 0, stop = j < order.length ? order[j].span!.first : tokens.length;
    const group = order.splice(i, j - i).slice(0, stop - start);
    group.forEach((item, k) => {
      item.span = { first: start + Math.floor((stop - start) * k / group.length), after: start + Math.floor((stop - start) * (k + 1) / group.length) };
    });
    order.splice(i, 0, ...group);
    i += group.length;
  }
  if (!order.length) {
    // Every cue landed on already-claimed words; keep one cue on the whole line.
    order.push({ ...located[0], span: { first: 0, after: tokens.length }, exact: false });
  }
  return order.map(item => {
    let { first, after } = item.span!;
    const quote = () => masked.slice(words[first].from, words[after - 1].to).replace(/\s+/g, " ").trim();
    while (after - first > 1 && quote().length > 140) after--;
    const whole = item.exact && !/[[<]/.test(item.cue.phrase);
    return whole ? item.cue : { ...item.cue, phrase: quote().slice(0, 140) };
  });
}
