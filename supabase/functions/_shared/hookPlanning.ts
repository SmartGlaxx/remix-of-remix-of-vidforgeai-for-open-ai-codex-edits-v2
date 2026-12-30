import { gateHook, HOOK_MAX_RETRIES, selectHook, type HookCandidate, type HookPlan, type HookProgress, type HookRatings, type HookSpec, type HookStrategy } from "./hookIntelligence.ts";

type HookReply = { candidates?: HookCandidate[]; reviews?: HookRatings[] };
type HookRequest = (body: Record<string, unknown>, label: string) => Promise<HookReply>;

export function candidateFromSpec(spec: HookSpec): HookCandidate {
  const { strategy, openingNarration, firstFrame, timedVisualBeats, curiosityGap, audienceRelevance,
    emotionalTarget, promisedPayoff, payoffLocation, payoffAnchor, transition, productionConstraints } = spec;
  return { strategy, openingNarration, firstFrame, timedVisualBeats, curiosityGap, audienceRelevance,
    emotionalTarget, promisedPayoff, payoffLocation, payoffAnchor, transition, productionConstraints };
}

async function review(candidates: HookCandidate[], request: HookRequest, manuscript?: string) {
  const { reviews } = await request({ action:"story_hook_review", candidates, ...(manuscript ? { manuscript } : {}) }, "Reviewing opening hooks…");
  if (reviews?.length !== candidates.length) throw new Error("The critic returned an incomplete hook review.");
  return reviews;
}

/** A retry is an editorial revision after a confirmed score, never a transport retry. */
export async function planHooks(request: HookRequest, initial: HookProgress | undefined,
  save: (progress: HookProgress, plan?: HookPlan) => Promise<void>, recentStrategies: HookStrategy[] = []) {
  let state = initial ?? { attempts:0, scored:[] };
  while (state.attempts <= HOOK_MAX_RETRIES) {
    const previous = selectHook(state.scored);
    const revise = state.attempts % 2 === 1 ? previous : undefined;
    let candidates = state.candidates;
    if (!candidates) {
      ({ candidates } = await request({
        action:"story_hooks", recentStrategies,
        ...(revise ? { revise:candidateFromSpec(revise) } : {}),
        ...(previous ? { feedback:previous.failedChecks.concat(Object.values(previous.ratings).map(item=>item.reason)).join(" ").slice(0,2200) } : {}),
      }, "Writing opening hooks…"));
      if (candidates?.length !== (revise ? 1 : 5)) throw new Error("The writer returned an incomplete set of opening hooks.");
      state = { ...state, candidates };
      await save(state);
    }
    const ratings = await review(candidates, request);
    const attempts = state.attempts + 1;
    const assessed = candidates.map((candidate,i)=>gateHook(candidate, ratings[i], attempts));
    const ranked = [...assessed,...state.scored].sort((a,b)=>b.score-a.score);
    const selected = selectHook(ranked);
    // Save five distinct choices including the passing winner, even when a
    // lower-scoring candidate is the only one that meets all the minimums.
    const scored = [selected,...ranked].filter((item,i,all)=>all.findIndex(other=>other.strategy===item.strategy)===i).slice(0,5);
    state = { attempts, scored };
    const plan = selected.status === "passed" || attempts > HOOK_MAX_RETRIES
      ? { selected:{ ...selected, attempts }, candidates:scored }
      : undefined;
    await save(state, plan);
    if (plan) return plan;
  }
  throw new Error("The saved hook retry state is invalid.");
}

export async function chooseHookStyle(strategy: HookStrategy, request: HookRequest, prior?: HookSpec, rewrite = false) {
  const { candidates } = await request({
    action:"story_hooks", onlyStrategy:strategy,
    ...(rewrite && prior ? { revise:candidateFromSpec(prior), feedback:prior.failedChecks.join(" ") } : {}),
  }, "Writing the selected hook style…");
  if (candidates?.length !== 1 || candidates[0].strategy !== strategy) throw new Error("The writer did not return the selected hook style.");
  const ratings = await review(candidates,request);
  return gateHook(candidates[0], ratings[0], rewrite && prior ? prior.attempts + 1 : 1, "user");
}

export async function reviewAuthoredHook(candidate: HookCandidate, request: HookRequest, manuscript: string) {
  // Keep short scripts intact; reserve one character for the separator when
  // sampling a long script so the critic's 12,000-character limit is respected.
  const context = manuscript.length <= 12_000
    ? manuscript
    : manuscript.slice(0,4000) + "\n" + manuscript.slice(-7999);
  const ratings = await review([candidate],request,context);
  return gateHook(candidate, ratings[0], 1, "user", true);
}
