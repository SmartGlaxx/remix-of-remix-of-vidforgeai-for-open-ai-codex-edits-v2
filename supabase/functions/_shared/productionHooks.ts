import { sentences } from "./explainerPlan.ts";
import { hookTokens, openingDirection, type HookCandidate } from "./hookIntelligence.ts";

export function spokenOpening(text: string) {
  return sentences(text.trimStart())[0]?.trim() ?? "";
}

/** Replace only the first spoken sentence, preserving all remaining text and sections. */
export function lockOpening<T extends {text:string}>(sections: T[], line: string, expected?: string): T[] {
  if (!line.trim()) return sections;
  const index = sections.findIndex(section=>section.text.trim());
  if (index < 0) return sections;
  const text = sections[index].text.trimStart();
  const opening = expected && text.startsWith(expected) ? expected : spokenOpening(text);
  if (opening === line) return sections;
  return sections.map((section,i)=>i === index ? {...section,text:[line,text.slice(opening.length).trimStart()].filter(Boolean).join(" ")} : section);
}

export function plannedOpening(hook: HookCandidate, format: string) {
  return `Scene one only. Start the action on the very first frame. Preserve all supplied spoken lines.\n${openingDirection(hook,format)}`;
}

export function authoredOpening(text:string, firstPicture?:string): HookCandidate {
  const picture = firstPicture?.trim().slice(0,380) || "The author has not specified the opening picture yet.";
  // The critic rejects an empty anchor, so point it at the author's own closing words.
  const closing = sentences(text.trim()).map(sentence=>hookTokens(sentence)).filter(tokens=>tokens.length).at(-1);
  const payoffAnchor = closing?.slice(0,7).join(" ").slice(0,140).trim() || "ending";
  return {
    strategy:"Story tension", openingNarration:spokenOpening(text).slice(0,220), firstFrame:picture,
    timedVisualBeats:Array.from({length:5},(_,second)=>({second,visual:"No timed action was supplied by the author."})),
    curiosityGap:"Assess the question planted by the authored opening.",
    audienceRelevance:"Judge the opening against the supplied brief.", emotionalTarget:"Judge the emotion present in the original.",
    promisedPayoff:"Does the ending resolve what the opening sets up?", payoffLocation:"Ending", payoffAnchor,
    transition:"Assess whether the opening leads into the following action.", productionConstraints:"Preserve the authored words and any supplied visuals.",
  };
}

export function productionChapterAnchors(sections: {text:string}[]) {
  return sections.filter(section=>section.text.trim()).slice(1,16)
    .map(section=>hookTokens(spokenOpening(section.text)).slice(0,7).join(" ").slice(0,140)).filter(Boolean);
}
