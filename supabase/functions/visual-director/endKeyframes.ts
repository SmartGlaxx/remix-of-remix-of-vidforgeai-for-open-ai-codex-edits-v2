import { insertEndKeyframes, type ShotGuide, type VisualDirectorPlan } from "../_shared/visualDirector.ts";

export type EndKeyframeEntry = { after_shot_index: number; guide: ShotGuide };
export type EndKeyframeFetchResult =
  | { ok: true; keyframes: EndKeyframeEntry[] }
  | { ok: false; error: string; status: number; retryable: boolean };

export type EndKeyframeCompletion =
  | { ok: true; plan: VisualDirectorPlan }
  | { ok: false; error: string; status: number; missing: number[] };

const MAX_ATTEMPTS = 3;

/**
 * Collects closing keyframes for `targets` with targeted retries for only the skipped shots.
 * Never silently swallows provider errors, timeouts, or omitted shots.
 */
export async function completeEndKeyframes(
  plan: VisualDirectorPlan,
  targets: number[],
  fetchEnds: (openers: ShotGuide[], remaining: number[], attempt: number) => Promise<EndKeyframeFetchResult>,
): Promise<EndKeyframeCompletion> {
  const uniqueTargets = [...new Set(targets)].filter((n) => plan.shots.some((s) => s.shot_index === n));
  if (!uniqueTargets.length) return { ok: true, plan };

  const collected = new Map<number, ShotGuide>();
  let remaining = uniqueTargets;
  let lastError = "";
  let lastStatus = 422;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS && remaining.length > 0; attempt++) {
    const remainingSet = new Set(remaining);
    const openers = plan.shots.filter((s) => remainingSet.has(s.shot_index));
    const res = await fetchEnds(openers, remaining, attempt);
    if ("error" in res) {
      lastError = res.error;
      lastStatus = res.status;
      if (!res.retryable) {
        return { ok: false, error: res.error, status: res.status, missing: remaining };
      }
      continue;
    }

    for (const entry of res.keyframes) {
      if (
        entry &&
        typeof entry.after_shot_index === "number" &&
        remainingSet.has(entry.after_shot_index) &&
        entry.guide &&
        typeof entry.guide === "object" &&
        typeof entry.guide.image_prompt === "string" &&
        entry.guide.image_prompt.trim().length > 0
      ) {
        collected.set(entry.after_shot_index, entry.guide);
      }
    }

    remaining = uniqueTargets.filter((idx) => !collected.has(idx));
    if (remaining.length > 0) {
      lastError = `planner omitted shot${remaining.length === 1 ? "" : "s"} ${remaining.join(", ")}`;
      lastStatus = 422;
    }
  }

  if (remaining.length > 0) {
    const shotList = remaining.join(", ");
    const reason = lastError ? ` (${lastError})` : "";
    return {
      ok: false,
      error: `Could not plan closing picture${remaining.length === 1 ? "" : "s"} for shot${remaining.length === 1 ? "" : "s"} ${shotList}${reason}. Completed batches are kept — click Continue planning to retry.`,
      status: lastStatus,
      missing: remaining,
    };
  }

  const ends: EndKeyframeEntry[] = uniqueTargets.map((after_shot_index) => ({
    after_shot_index,
    guide: collected.get(after_shot_index)!,
  }));
  return { ok: true, plan: insertEndKeyframes(plan, ends, uniqueTargets) };
}