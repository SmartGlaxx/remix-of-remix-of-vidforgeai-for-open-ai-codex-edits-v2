type Scene = { saved?: boolean; image?: string; image_url?: string; audio?: string; direction?: { sound?: string }; technical?: unknown; chart?: { series?: unknown[] }; endImage?: string };

/** Counts persisted production milestones, never guesses elapsed render time. */
export function exportProductionProgress(job: { state: string; format: string; seconds: number; scenes?: Scene[] | null; output_path?: string | null }, expectedScenes: number) {
  const scenes = job.scenes ?? [];
  const total = Math.max(1, expectedScenes, scenes.length);
  const images = scenes.filter(s => s.saved || s.image || s.image_url || s.technical || job.format === "data" && s.chart?.series?.length).length;
  const voices = scenes.filter(s => s.saved || s.audio || s.direction?.sound === "silence").length;
  const clips = scenes.filter(s => s.saved).length;
  const panels = job.format === "comic" ? scenes.filter(s => s.saved || s.endImage).length : 0;
  const steps = total * (job.format === "comic" ? 5 : 4) + 1;
  const completed = scenes.length + images + voices + clips + panels;
  const percent = job.state === "done" && job.output_path ? 100 : Math.min(99, Math.floor(completed / steps * 100));
  return { percent, detail: `${Math.min(total, images)} of ${total} pictures · ${Math.min(total, voices)} of ${total} narration tracks · ${clips} of ${total} clips saved` };
}

export function clipProductionProgress(saved: number, total: number, finished: boolean) {
  return finished ? 100 : total > 0 ? Math.min(99, Math.floor(Math.max(0, saved) / total * 95)) : 0;
}