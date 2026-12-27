const performanceTags = /\[[^\]]*\]|<break\b[^>]*>/gi;

export function stripPerformanceTags(text: string) {
  return text.replace(performanceTags, " ").replace(/\s+/g, " ").trim();
}

// Mask cues without shifting source offsets used for verbatim sentence cuts.
export function maskPerformanceTags(text: string) {
  return text.replace(performanceTags, cue => " ".repeat(cue.length));
}

export function countSpokenWords(text: string) {
  return stripPerformanceTags(text).match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

// Keep performance cues whole when distributing narration across shots.
export function narrationTokens(text: string) {
  return text.match(/\[[^\]]*\]|<break\b[^>]*>|[^\s[<]+|[<[]/gi) ?? [];
}

export const performanceTagBrief = `Direct the narration at emotional turning points with occasional inline audio tags.
Use short cues such as [deep breath], [soft gasp], [sighs], [chuckles], [clears throat],
[whispers], [trembling voice], or [firm, resolute] immediately before the words they affect.
Use ellipses or em dashes for natural hesitation and <break time="0.8s" /> for a deliberate pause of 0.5 to 1.2 seconds.
Place these cues only in narration, outside quoted cue phrases and typography.
Keep spoken words within the requested budget and leave room for the pauses. Avoid stacking cues or tagging every sentence.`;
