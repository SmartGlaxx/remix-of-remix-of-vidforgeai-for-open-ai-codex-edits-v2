import { EXPLAINER_WRITING_STYLE_V1_PROVISIONAL } from "../supabase/functions/_shared/explainerWritingStyle.ts";
import { countSpokenWords } from "../supabase/functions/_shared/narrationPerformance.ts";
import { targetNarrationWords } from "../supabase/functions/_shared/explainerPlan.ts";

export const hookStrategies = [
  "Curiosity gap", "Open loop", "Unexpected revelation", "Contradiction", "Counterintuitive truth",
  "Immediate conflict", "Emotional recognition", "Personal relevance", "Unexpected consequences",
  "Transformation", "Before-and-after contrast", "Visual mystery", "Visual metaphor", "Immediate value",
  "In medias res", "Unresolved problem", "Demonstration", "Compelling question", "Dramatic contrast",
  "Unexpected scale", "Pattern interruption", "Common misconception", "Relatable frustration",
  "Prediction", "Hidden mechanism", "Story tension", "Future consequence",
] as const;
export type HookStrategy = typeof hookStrategies[number];
export const hookWeights = { attention:20, curiosity:20, visualImpact:15, relevance:10, synergy:10, clarity:10, originality:5, truthfulness:10 } as const;
export type HookCriterion = keyof typeof hookWeights;
export const hookCriteria = Object.keys(hookWeights) as HookCriterion[];
export const hookLabels: Record<HookCriterion, string> = {
  attention:"Immediate attention", curiosity:"Curiosity", visualImpact:"Visual impact", relevance:"Audience relevance",
  synergy:"Narration and visual fit", clarity:"Clarity", originality:"Originality", truthfulness:"Truthfulness and payoff",
};
export const HOOK_PASS_SCORE = 85;
export const HOOK_MINIMUM = 70;
export const HOOK_MAX_RETRIES = 5;
export const HOOK_ROLE_RULES = {
  opening: { pass:85, criteria:hookCriteria },
  bridge: { pass:75, criteria:["curiosity","relevance","clarity"] },
  handoff: { pass:75, criteria:["curiosity","synergy"] },
  loop: { pass:75, criteria:["truthfulness","clarity"] },
  payoff: { pass:75, criteria:["truthfulness","relevance"] },
} as const;
export type HookRole = keyof typeof HOOK_ROLE_RULES;
export type HookCandidate = {
  strategy: HookStrategy;
  openingNarration: string;
  firstFrame: string;
  timedVisualBeats: { second: number; visual: string }[];
  curiosityGap: string;
  audienceRelevance: string;
  emotionalTarget: string;
  promisedPayoff: string;
  payoffLocation: string;
  payoffAnchor: string;
  transition: string;
  productionConstraints: string;
};
export type HookRatings = Record<HookCriterion, { score: number; reason: string }>;
export type HookSpec = HookCandidate & {
  ratings: HookRatings; score: number; estimatedSeconds: number;
  status: "passed" | "weak"; strategySource: "auto" | "user"; userAuthored: boolean;
  attempts: number; failedChecks: string[];
};
export type RetentionPlan = {
  bridge: string;
  chapterHooks: string[];
  openLoops: { setup: string; resolution: string; chapterIndex: number; spokenAnchor: string }[];
};
export type HookPlan = {
  selected: HookSpec;
  candidates: HookSpec[];
  retention?: RetentionPlan;
  chapterAnchors?: string[];
  sceneNeedsRegeneration?: boolean;
  reviewedGuide?: string;
  needsAuthoredReview?: boolean;
};
export type HookProgress = { attempts: number; candidates?: HookCandidate[]; scored: HookSpec[] };
export type HookPoint = {
  role: HookRole; start: number; end: number; scene: number; planned: string; spoken: string; stillPaths: string[];
  timingIssue?: string;
};
export type HookReportPoint = HookPoint & {
  status: "passed" | "weak"; score: number; reasons: string[]; ratings?: Partial<HookRatings>;
};
export type HookReport = {
  status: "passed" | "weak" | "unavailable"; outputPath?: string; openingScore: number; points: HookReportPoint[]; summary: string;
};

export const firstBeatRules: Record<string, string> = {
  director:"Open on a cinematic action, visible consequence, or revealing detail. Motivate all camera movement and preserve the cut’s dialogue and continuity.",
  whiteboard:EXPLAINER_WRITING_STYLE_V1_PROVISIONAL.whiteboardOpening,
  character:"Start on a readable, expressive pose in the middle of a purposeful action.",
  "stick-figure":"Open mid-action with a distinctive silhouette and use facial expression or props to show the stakes.",
  illustrated:"Open on a decisive storybook moment with a readable gesture and a visible consequence.",
  comic:"Fill the opening panel with the active conflict. Use a reveal that adds information to the scene.",
  silhouette:"Keep the action legible in profile and reveal the source of tension through a silhouette change.",
  papercut:"Start with a bold paper shape in motion and reveal a meaningful contrasting layer.",
  motiongraphics:"Transform one focal shape to make an abstract cause or consequence immediately recognizable.",
  data:"Make a readable and verified contrast the first visual. Keep labels or quantities clear on mute.",
  kinetic:"Show the central phrase at once and change its layout to make the meaning visible.",
  maps:"Open on a recognizable location or route with a clear geographic change, destination, or obstacle.",
  scientific:"Show the working mechanism or its surprising effect immediately with legible scale.",
  parallax:"Frame a decisive foreground action and use depth to reveal its cause or consequence.",
};

export function scoreHook(ratings: HookRatings) {
  return Math.round(hookCriteria.reduce((total, key) => total + ratings[key].score * hookWeights[key] / 100, 0) * 10) / 10;
}

export function hookBand(score: number) {
  return score >= 95 ? "Exceptional" : score >= 90 ? "Excellent" : score >= 85 ? "Approved" : score >= 75 ? "Needs revision" : "Rejected";
}

const genericOpening = /^(?:(?:\[[^\]]*\])\s*)*(?:welcome\b|hello\b|hi(?:\s+everyone|\s+there)?\b|hey(?:\s+everyone|\s+there|\s+guys)\b|good (?:morning|afternoon|evening)\b|in (?:this|today['’]s) video\b|today (?:we\b|we['’]ll\b)|(?:please )?(?:like|subscribe)\b)/iu;
const genericFrame = /^(?:an?\s+|the\s+)?(?:blank (?:screen|frame|canvas)|black screen|empty (?:establishing shot|scene)|generic establishing shot|title card|channel logo|logo screen|static neutral pose|neutral pose|fade[ -]in)\b/iu;
export const hookTokens = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
export function includesHookPhrase(source: string, phrase: string) {
  const needle = hookTokens(phrase).join(" ");
  return !!needle && (" " + hookTokens(source).join(" ") + " ").includes(" " + needle + " ");
}

export function gateHook(candidate: HookCandidate, ratings: HookRatings, attempts: number, strategySource: "auto" | "user" = "auto", userAuthored = false): HookSpec {
  const score = scoreHook(ratings);
  const spokenWords = countSpokenWords(candidate.openingNarration);
  const estimatedSeconds = Math.round(spokenWords * 60 / targetNarrationWords(60) * 100) / 100;
  const failedChecks: string[] = [];
  if (spokenWords > targetNarrationWords(5)) failedChecks.push("The opening exceeds five seconds at the planned speaking pace.");
  if (genericOpening.test(candidate.openingNarration.trim()) ||
      /(?:\blike\b.{0,28}\bsubscribe\b|\bsubscribe to (?:our|the|my) channel\b)/iu.test(candidate.openingNarration) ||
      /^have you ever wondered\b[^.!?]*[.!?]?$/iu.test(candidate.openingNarration.trim()) &&
      countSpokenWords(candidate.openingNarration) < 6) failedChecks.push("The opening begins with a generic introduction or asks viewers to subscribe.");
  if (genericFrame.test(candidate.firstFrame.trim()) || candidate.timedVisualBeats.length !== 5 ||
      candidate.timedVisualBeats.some((beat, i) => beat.second !== i || !beat.visual.trim()) ||
      !spokenWords && !candidate.curiosityGap.trim()) failedChecks.push("The opening needs a meaningful first frame and five timed visual beats.");
  if (!candidate.promisedPayoff.trim() || !candidate.payoffLocation.trim() || !candidate.payoffAnchor.trim()) failedChecks.push("The promised payoff has no planned resolution.");
  for (const key of ["attention","clarity","truthfulness"] as const) {
    if (ratings[key].score < HOOK_MINIMUM) failedChecks.push(hookLabels[key] + " scored below " + HOOK_MINIMUM + ".");
  }
  if (ratings.synergy.score < 35) failedChecks.push("The narration and visuals conflict.");
  if (ratings.visualImpact.score < 35) failedChecks.push("The planned first picture is too weak or difficult to execute.");
  if (score < HOOK_PASS_SCORE) failedChecks.push("The overall score is below " + HOOK_PASS_SCORE + ".");
  return { ...candidate, ratings, score, estimatedSeconds, status:failedChecks.length ? "weak" : "passed", strategySource, userAuthored, attempts, failedChecks };
}

export function selectHook(candidates: HookSpec[]) {
  const ranked = [...candidates].sort((a,b) => b.score - a.score);
  return ranked.find(candidate => candidate.status === "passed") ?? ranked[0];
}

export function openingDirection(hook: HookCandidate, format: string) {
  return [
    firstBeatRules[format] ?? "Start with a deliberate visual change that gives the viewer a reason to continue.",
    `Frame one: ${hook.firstFrame}`,
    ...hook.timedVisualBeats.map(beat => `${beat.second}–${beat.second + 1}s: ${beat.visual}`),
    `Transition: ${hook.transition}`,
    "Use motion that serves the action. Avoid arbitrary zooms, flashing effects, and rapid cuts.",
  ].join("\n");
}

export function reviewHookPoint(point: HookPoint, ratings: Partial<HookRatings>, checks: string[]) {
  const rule = HOOK_ROLE_RULES[point.role];
  const keys = [...rule.criteria] as HookCriterion[];
  const reasons = [...checks];
  if (point.timingIssue) reasons.push(point.timingIssue);
  if (keys.some(key => !ratings[key])) reasons.push("Some criteria could not be verified.");
  const score = point.role === "opening" && keys.every(key => ratings[key])
    ? scoreHook(ratings as HookRatings)
    : Math.round(keys.reduce((sum, key) => sum + (ratings[key]?.score ?? 0), 0) / keys.length);
  if (point.role === "opening" && ["attention","clarity","truthfulness"].some(key => (ratings[key as HookCriterion]?.score ?? 0) < HOOK_MINIMUM)) {
    reasons.push("At least one required opening criterion is below 70.");
  }
  if (score < rule.pass) reasons.push(`The score is below the ${point.role} pass mark of ${rule.pass}.`);
  const status = reasons.length ? "weak" : "passed";
  return { ...point, score, status, reasons: [...reasons, ...keys.flatMap(key => ratings[key]?.reason ? [ratings[key]!.reason] : [])], ratings } as HookReportPoint;
}

export function checkWrittenPayoff(plan: HookPlan, spoken: string) {
  const text = spoken.trimStart();
  const opening = plan.selected.openingNarration;
  const body = opening && text.startsWith(opening) ? text.slice(opening.length) : text;
  if (plan.selected.userAuthored || includesHookPhrase(body, plan.selected.payoffAnchor)) return plan;
  const failedChecks = [...new Set([...plan.selected.failedChecks, "The saved narration is missing the promised payoff phrase."])];
  return { ...plan, selected: { ...plan.selected, status:"weak" as const, failedChecks } };
}
