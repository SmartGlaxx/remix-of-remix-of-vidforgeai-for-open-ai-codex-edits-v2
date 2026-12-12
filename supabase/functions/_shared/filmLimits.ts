import type { Shot } from "./filmEngine.ts";

export const defaultParallelShots = 8;
export function workerLimit(raw: string | undefined, fallback: number) {
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

export function filmLimits(get: (name: string) => string | undefined, requested?: number) {
  const ceiling = workerLimit(get("FILM_LTX_WORKERS"), defaultParallelShots);
  return {
    clips: Math.min(requested ?? ceiling, ceiling),
    boards: workerLimit(get("FILM_BOARD_WORKERS"), ceiling),
    voices: workerLimit(get("FILM_VOICE_WORKERS"), ceiling),
    chapters: workerLimit(get("FILM_PLAN_WORKERS"), Math.ceil(ceiling / 3)),
    sections: workerLimit(get("FILM_STITCH_SECTIONS"), 6),
    stitch: workerLimit(get("FILM_STITCH_WORKERS"), 1),
  };
}

// Application reservation units, in US cents. Provider invoices depend on runtime.
export const filmRates = { plan: 5, check: 5, image: 8, voice: 2, clip: 12, stitch: 1, warmup: 4 };
export type FilmOperation = keyof typeof filmRates;

export async function settleWork(tasks: Promise<unknown>[]) {
  const results = await Promise.allSettled(tasks);
  const failed = results.find(result => result.status === "rejected");
  if (failed?.status === "rejected") throw failed.reason;
}

export function clipProgress(shots: Shot[], now = Date.now()) {
  const clips = shots.filter(shot => !shot.direction?.still_motion);
  const active = clips.filter(shot => shot.state === "generating");
  const done = clips.filter(shot => shot.state === "ready" && shot.video_path);
  const timings = done.flatMap(shot => shot.render_ms ? [shot.render_ms] : []);
  const mean = timings.reduce((a,b) => a+b,0) / timings.length;
  const elapsed = active.reduce((total,shot) => total + Math.min(mean, Math.max(0,now - (shot.started_ms ?? now))),0);
  const eta = active.length && timings.length
    ? Math.ceil(Math.max(0, (clips.length - done.length) * mean - elapsed) / active.length / 1000)
    : null;
  return { running: active.length, completed: done.length, queued: clips.filter(s=>s.state==="queued").length,
    clips: clips.length, eta, averageMs: timings.length ? Math.round(mean) : null };
}
