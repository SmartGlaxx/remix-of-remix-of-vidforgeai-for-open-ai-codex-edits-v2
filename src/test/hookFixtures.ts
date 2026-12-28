import { hookCriteria, hookStrategies, type HookCandidate, type HookRatings } from "../../supabase/functions/_shared/hookIntelligence";

export const hookCandidates: HookCandidate[] = hookStrategies.slice(0,5).map(strategy=>({
  strategy, openingNarration:"", firstFrame:"A red signal interrupts a moving train.",
  timedVisualBeats:Array.from({length:5},(_,second)=>({second,visual:"A signal changes as the train approaches."})),
  curiosityGap:"Why did the signal change?", audienceRelevance:"Commuters depend on clear signals.",
  emotionalTarget:"Curiosity", promisedPayoff:"The brakes respond to the signal.",
  payoffAnchor:"The brakes respond to the signal.", payoffLocation:"The ending.",
  transition:"Follow the signal through the system.", productionConstraints:"A single readable frame with clear movement.",
}));
export const hookRatings = (score=92): HookRatings => Object.fromEntries(hookCriteria.map(key=>[key,{score,reason:"Grounded in the brief."}])) as HookRatings;
export function mockHookReply(body: {action?: string; onlyStrategy?: HookCandidate["strategy"]; candidates?: HookCandidate[]}) {
  if (body.action==="story_hooks") return { candidates:body.onlyStrategy ? [{...hookCandidates[0],strategy:body.onlyStrategy}] : hookCandidates };
  if (body.action==="story_hook_review") return { reviews:body.candidates?.map(()=>hookRatings()) };
}
