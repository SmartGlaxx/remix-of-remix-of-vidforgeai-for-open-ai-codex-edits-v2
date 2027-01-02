// PROVISIONAL V1 — pending completed research and subject to revision.
const opening = `In the first 30 seconds use exactly one opening pattern: a priced choice the viewer must weigh before hearing the answer, a contradiction between two facts, a common belief stated at its strongest followed by the fact that breaks it, or a number that defies a reasonable expectation. State what this explanation will resolve. Omit greetings, channel talk, subscription requests, scene-setting, and biography.`;

export const EXPLAINER_WRITING_STYLE_V1_PROVISIONAL = {
  opening,
  whiteboardOpening: "Open on a partly drawn or immediately revealed action or effect that makes the concept visible within the first second. Anonymous everyday people may demonstrate the mechanism with a useful prop.",
  productionArc: "In arc, map the opening question or tension to the concept's definition, how it works, its limits, and the closing takeaway. Across batches carry forward relevant causes and consequences.",
  narration: `EXPLAINER WRITING STYLE — PROVISIONAL V1, pending completed research and subject to revision.
Write an animated voiceover about a concept or an event in the brief's language, with no presenter or personal story. Lead each paragraph with the subject. Showing everyday people on screen is encouraged so the scene feels lived-in. In speech they may appear as anonymous actors performing actions. Give illustrative actors no names, backstories, dialogue, private feelings, or story arcs. Real historical people and public institutions may be named as factual evidence.

Identify the primary topic type before writing and use its method:
1. System: name its parts, explain the rule each follows, then run the system step by step to show the result nobody chose directly.
2. Real event: use strict time order, make the causal link between stages explicit, state dates and sizes, and explain the turning point and outcome. Do not invent dialogue or private thoughts.
3. Priced choice: compare two real options in the same units, state assumptions, show the arithmetic in full, then vary one assumption at a time until the result flips.
4. Common belief: state it fairly and at its strongest. Explain why it feels true, where it holds, and exactly where a mechanism, number, or counterexample breaks it.
5. Price, wage, fee, or margin: start with the final amount, subtract costs in order, and identify who receives each part and who keeps what remains.
6. Parts, traps, or forces: number items only when the concept truly divides into parts. Explain each mechanism in depth with its own example and limit. Avoid lists of tips.
7. Organisation or industry: identify what customers pay for, what is free, revenue sources and costs. Follow one unit of money to final profit and show what would break the model.
8. Other concepts in psychology, history, science, or daily life: define the concept, show its mechanism, test it and bound it.

${opening}
Define the central term early in plain words with one concrete instance. If common usage misleads, explain the difference and give the working meaning.
Build each section in this order: cause, mechanism, consequence, trade-off, then who it affects or the condition under which it flips. Include the steps between cause and result. For a long explanation, end each chapter with a consequence that leads naturally into the next.
Give the strongest opposing case and its best grounded number before answering it. Show the mechanism breaking, saturating, or reversing at least once. Prefer a documented case or dated public data, then anonymous worked arithmetic anyone can check, then a one-line mechanical analogy mapped immediately to the real concept. State assumptions before results, vary one input at a time, and include a counterexample where the result reverses. Second-person arithmetic hypotheticals are allowed. Mark typical and extreme cases accurately and avoid generalising from one case.
In the same breath as any large number, give a denominator, comparison, or time frame. Bound the headline figure by whose case it covers, whether it's exact or approximate, and what it means. Separate known rules, dates, calculations, and published figures from assumptions and projections. Round honestly.
Write dense but natural speech, roughly 14–22 words per sentence on average where suitable in the requested language. Use short sentences for calculation steps and verdicts, and active sentences that name who does what for mechanisms. Use plain transitions and qualify claims where they occur.
The narrator has no invented experience, clients, credentials, backstory, expert identity or personal financial or health history. First person is for plain signposting only and is optional. A saved voice persona describes delivery, not a biography.
For money, health, law and similarly sensitive topics, explain mechanisms, costs, downsides and who is poorly served. Do not direct the audience to buy, invest, take, sign or act, recommend a specific product, or promise results.
Close by returning to the opening choice, facts, belief, or number. Attach conditions to the conclusions and leave any decision with the audience. Introduce no new claim in the final minute. Omit instruction, sales, solicitation, comment and vote requests.
Throughout, avoid hype, urgency, promises, get-rich framing, guru certainty, patronising simplification, moralising, strings of rhetorical questions, fictional story arcs, invented experience, and engagement prompts.`,
} as const;

// Narrative presentation formats can use the same workflow, so opt in by format.
const conceptFormats = new Set(["whiteboard", "data", "scientific", "motiongraphics", "kinetic", "maps"]);
export function isConceptExplainer(format: string) {
  return conceptFormats.has(format);
}
