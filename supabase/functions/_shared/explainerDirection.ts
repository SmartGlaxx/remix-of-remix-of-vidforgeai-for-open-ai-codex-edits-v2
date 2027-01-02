import { EXPLAINER_WRITING_STYLE_V1_PROVISIONAL, isConceptExplainer } from "./explainerWritingStyle.ts";
import { emotionDirection, normalizeNarrationEmotion, type NarrationEmotion } from "./narrationEmotion.ts";

// Available operations map to real render paths. Keep future formats out until a renderer exists.
export const treatments = {
  illustrated: ["establish", "inspect", "reveal"],
  silhouette: ["profile", "distance", "negative_space"],
  papercut: ["tableau", "paper_slide", "paper_lift"],
  whiteboard: ["trace_across", "trace_down", "trace_outward"],
  comic: ["exchange", "reaction", "discovery"],
  motiongraphics: ["locate", "connect", "isolate"],
  data: ["evidence", "mechanism", "consequence"],
  kinetic: ["word_stack", "phrase_reveal", "contrast_words"],
  maps: ["route_trace", "location_reveal", "timeline_reveal"],
  scientific: ["assemble", "cutaway", "flow"],
  parallax: ["push_depth", "lateral_depth", "reveal_depth"],
} as const;
export type WorkerFormat = keyof typeof treatments;
export interface BeatDirection {
  boundary?: "same_shot"|"camera_cut"|"new_scene"|"time_passage";
  purpose: string;
  subject: string;
  location: string;
  before: string;
  after: string;
  treatment: string;
  focus: [number, number];
  destination: [number, number];
  seconds: number;
  sound: "speech" | "silence";
  emotion?: NarrationEmotion;
  reprise?: string;
  speaker?: string;
  voice?: string;
}
export interface ProductionBible {
  genre: string;
  audience: string;
  language: string;
  style: string;
  arc: string;
  world: string;
}
const briefs: Record<WorkerFormat,string> = {
  illustrated: "Stage a decisive instant per painting. Establish geography, inspect a specific clue, or reveal the setting around a detail. Match landmarks and gaze across cuts.",
  silhouette: "Stage readable profiles against light. Distance between figures carries emotion; preserve negative space between limbs. Establish depth through overlaps and screen direction.",
  papercut: "Compose a tactile paper theatre. Stage distinct silhouettes with overlapping edges, a consistent light source and paper grain. Choose a held tableau, lateral slide, or stepped lift toward a detail.",
  whiteboard: "Arrange actual ink in reading order. Choose a horizontal process, vertical hierarchy, or radial explanation. Put the cause at the reveal origin and the consequence last.",
  comic: "Tell the story through posture and framing alone. Never draw any speech or thought balloon, even empty. Compose two single panels per beat: setup and reply, held reaction, or clue revealed. Specify each panel separately in prompt/endPrompt. Maintain eyelines, hand ownership and screen direction across the gutter.",
  motiongraphics: "Plan a single spatial relationship per scene. Place the subject at focus and its related object at destination in normalized image coordinates. Locate draws attention to a point; connect traces a relationship; isolate frames a detail.",
  kinetic: "Select a short exact phrase from the spoken line as typography with a text field quoting the exact spoken words. Use word_stack for a vertical stack, phrase_reveal for sequential words, contrast_words for a two-part contrast. Let the voice and negative space determine the pace. Preserve exact spelling and script; avoid reproducing the whole narration as a title.",
  maps: "For spatial stories return map with kind route and ordered points containing label,x,y. For chronology return map with kind timeline and ordered points containing label,x,y. Points must have normalized coordinates 0 to 1. Return map.points in order with grounded place labels, normalized coordinates, and route_trace or location_reveal. For chronology return map.points with dates, timeline_reveal. Use coordinates and dates only from the user brief or well-established knowledge; where facts cannot be grounded, choose a fictional place and make that clear in the narration. Preserve places and dates across chapters.",
  scientific: "Plan an evidence-led demonstration. Emit technical:{title,parts:[{id,label,x,y,shape}],links:[{from,to}]}. Parts describe the actual process or mechanism. Choose each shape from circle, box, blade, gear, pipe, vessel to match its function; positions are normalized. Stage assemble one part at a time, cutaway a connected inner part, or flow along the directed links. Use supplied facts and units; do not invent measurements.",
  parallax: "Plan depth in a distant scenic background and two nearer procedural silhouette planes. Emit depth:{planes:[{kind,color,height,offset}]} with exactly two planes, midground then foreground; heights normalized 0–1, offset in 0–1. Describe the subject and ground silhouettes in visual terms. Choose a camera movement motivated by the scene, then keep near planes moving more than the far plane. Keep shapes and lighting coherent across adjacent cuts.",
  data: "Choose the comparison that establishes the claim. Use common units and actual supplied data or named worked assumptions. Use cumulative operations only for a mechanism; allow a concrete consequence to use artwork.",
};
export const performanceBrief = "Stage one motivated performance in the available seconds. Use movements to time anticipation, contact, reaction and settle where appropriate. Specify who acts, who notices, gaze direction, prop ownership and the resulting state. Play comedy through a held reaction, suspense through a withheld reveal, instruction through a legible action. Honor the genre of the actual brief.";

/** Repair bounded model formatting without inventing missing scene direction or narration. */
export function reconcileSceneDirection(plan: unknown): void {
  const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === "object" && !Array.isArray(value);
  if (!record(plan) || !Array.isArray(plan.scenes)) return;
  const concise = (text: string) => {
    const clean = text.trim().replace(/\s+/g, " ");
    if (clean.length <= 350) return clean;
    const prefix = clean.slice(0, 350);
    const boundary = prefix.lastIndexOf(" ");
    return (boundary > 250 ? prefix.slice(0, boundary) : prefix).trim();
  };
  for (const scene of plan.scenes) {
    if (!record(scene) || !record(scene.direction)) continue;
    const beat = scene.direction;
    beat.emotion = typeof scene.line === "string" && !scene.line.trim() ? "neutral" : normalizeNarrationEmotion(beat.emotion);
    for (const field of ["before", "after"] as const) {
      const value = beat[field];
      // Unexpected objects/numbers must still fail strict schema validation.
      if (value !== undefined && value !== null && typeof value !== "string") continue;
      const candidates = field === "before" ? [value, scene.prompt, scene.label] :
        [value, scene.endPrompt, scene.transitionText, scene.prompt, scene.label];
      const fallback = candidates.find(item => typeof item === "string" && item.trim());
      if (typeof fallback === "string") beat[field] = concise(fallback);
    }
    for (const field of ["focus", "destination"] as const) {
      const value = beat[field];
      if (Array.isArray(value) && value.length === 2 && value.every(n => typeof n === "number" && Number.isFinite(n))) {
        beat[field] = value.map(n => Math.min(1, Math.max(0, n)));
      }
    }
    if (typeof beat.seconds === "number" && Number.isFinite(beat.seconds)) {
      beat.seconds = Math.min(60, Math.max(1, beat.seconds));
    }
    // Narration is authoritative. A model can label a spoken opening as
    // silence even though it wrote a line; that mismatch should not stop
    // production or discard the creator's words.
    if (typeof scene.line === "string" &&
      (beat.sound === undefined || beat.sound === null || beat.sound === "speech" || beat.sound === "silence")) {
      beat.sound = scene.line.trim() ? "speech" : "silence";
    }
  }
}

export function directingBrief(format: WorkerFormat) {
  const concept = isConceptExplainer(format);
  const production = concept
    ? "Plan the whole explanation before planning scenes. Separate topic, audience, language and art style from the structure of the explanation. Honor the brief and its language. Distinguish evidence from interpretation."
    : "Plan the entire production before its scenes. Separate genre, audience, language, artistic style and narrative arc from the visual format. Use the user's requested genre and language. A mystery withholds evidence, a sitcom sets up a misunderstanding then holds for a reaction, a romance changes distance and trust, a tutorial reveals cause and verification, a documentary distinguishes evidence from interpretation. Select a structure appropriate to this particular brief.";
  const arc = concept ? EXPLAINER_WRITING_STYLE_V1_PROVISIONAL.productionArc
    : "Outline the beginning, turning points, unresolved threads and eventual payoff in arc, including at least one choice or discovery that affects a later scene.";
  return `${production} Respect supplied facts; omit unsupported factual claims. Preserve the existing production bible across batches.
Return production {genre,audience,language,style,arc,world}; world records recurring cast appearances, prop ownership, geography and lighting. Return scenes in sequence, each with direction {purpose,subject,location,before,after,treatment,focus,destination,seconds,sound,emotion,reprise?}. before and after are required nonempty plain strings, each under 300 characters. Even scene 0 needs before: describe its opening physical composition, not an absent previous scene. after describes the resulting visible state. Use stable subject and location IDs. Explain what visibly changes and why this changes the next beat. focus and destination are [x,y] normalized 0 to 1 in the artwork. seconds is a paced duration from 1 to 60. For speech write roughly two to two-and-a-half words per planned second, allowing pauses. Across batches finish only when start + requested scene count reaches total. ${arc} sound is "speech" or "silence"; a silent beat has line:"". For dialogue use one speaker per beat and assign a stable speaker ID. Use a voice ID only when explicitly supplied in the production context. Never invent voice IDs. For ordinary narration omit voice and speaker so the creator’s voice selection applies; for silent stories let the action carry the meaning. Respect user-supplied words. Use different shot durations when appropriate and fit the batch time. Keep established objects and their changed state across cuts. Reprise needs a specific dramatic or educational reason. ${briefs[format]} ${emotionDirection} Allowed treatment values: ${treatments[format].join(", ")}.`;
}

export function resolveTreatment(format:WorkerFormat, beat:BeatDirection, recent:BeatDirection[]) {
  const options:readonly string[]=treatments[format];
  const used = new Set<string>();
  let elapsed=0;
  for(let i=recent.length-1;i>=0 && elapsed<300;i--){
    const previous=recent[i];
    elapsed+=previous.seconds;
    if(previous.location===beat.location || previous.subject===beat.subject)used.add(previous.treatment);
  }
  if(options.includes(beat.treatment) && (!used.has(beat.treatment)||beat.reprise))return beat.treatment;
  // Only substitute another view of the same medium. Keep semantic operations intact.
  if(format==="data" || format==="motiongraphics" || format==="whiteboard")return options.includes(beat.treatment)?beat.treatment:options[0];
  const unused=options.find(option=>!used.has(option));
  if(unused)return unused;
  // Exhausted a small set of renderable views: use the least recent view.
  const lastSeen=new Map(recent.map((item,index)=>[item.treatment,index]));
  return [...options].sort((a,b)=>(lastSeen.get(a) ?? -1)-(lastSeen.get(b) ?? -1))[0];
}

/** Allocate the remaining batch budget proportionally. Spoken recordings still play at native speed. */
export function paceBeats(beats:BeatDirection[], seconds:number) {
  const sum=beats.reduce((total,beat)=>total+beat.seconds,0);
  for(const beat of beats)beat.seconds=Math.max(.1,Math.round(beat.seconds/sum*seconds*100)/100);
}
