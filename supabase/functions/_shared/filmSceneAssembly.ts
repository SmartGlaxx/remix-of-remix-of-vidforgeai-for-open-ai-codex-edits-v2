import { FILM_VIDEO_CONCURRENCY, type Assembly } from "./filmWorkflow.ts";
import type { FilmServices, Shot } from "./filmEngine.ts";

// Complete each scene with its saved narrator segment before chapter assembly.
// Render job IDs and outputs survive retries independently of paid LTX attempts.
export async function completeFilmScenes(s: FilmServices, shots: Shot[], preparing = false) {
  const limit = s.limits?.stitch ?? FILM_VIDEO_CONCURRENCY;
  let active = shots.filter(shot => {
    const render = shot.direction?.scene_render;
    return render && render.state !== "ready" && render.state !== "pending";
  }).length;
  let checked = 0;
  for (const shot of shots) {
    const direction = shot.direction;
    if (!direction?.scene_audio && preparing) continue;
    if (!direction?.scene_audio) throw new Error("A scene is missing its saved narration.");
    if (direction.scene_render?.state === "ready" && direction.scene_render.video_path) continue;
    if (!(direction.still_motion ? shot.board_start_path : shot.state === "ready" && shot.video_path)) continue;
    if (((!direction.scene_render || direction.scene_render.state === "pending") && active >= limit) || checked >= limit) continue;
    checked++;
    const render: Assembly = direction.scene_render ? { ...direction.scene_render } : {
      key: "scene-" + shot.request_id, indices: [shot.index], state: "pending",
    };
    const persist = () => s.shot(shot.id, { direction: { ...direction, scene_render: { ...render } } });
    if (render.state === "failed" || render.state === "checking" && !render.job_id) {
      await s.film({ state: "attention", error: render.error ?? "Scene assembly needs reconciliation. Saved visuals and narration are retained." });
      return false;
    }
    try {
      if (render.output_url) {
        render.video_path = await s.save(render.output_url, render.key);
        if (render.state !== "pending") active--;
        checked--;
        render.state = "ready";
      } else {
        if (render.state === "pending") {
          render.state = "checking";
          await persist();
          active++;
        }
        const url = direction.still_motion && s.image ? await s.image(shot.board_start_path!) : await s.video(shot.video_path!);
        const result = await s.stitch(render, [{ url, shot_index: 0 }], await s.audio(direction.scene_audio.path));
        Object.assign(render, result);
        if (render.output_url) render.state = "saving";
        if (render.state === "failed" || render.state === "checking" && !render.job_id) {
          await persist();
          await s.film({ state: "attention", error: render.error ?? "Scene assembly needs attention. Saved visuals and narration are retained." });
          return false;
        }
      }
      await persist();
    } catch (error) {
      if (error instanceof Error && error.message.includes("cost cap")) {
        render.state="pending";
        await persist();
        await s.film({state:"attention",error:error.message});
        return false;
      }
      render.state = render.output_url ? "save_failed" : "checking";
      render.error = render.output_url ? "Retry saving the completed scene." : "Scene assembly was interrupted. Reconcile the existing render before retrying.";
      await persist();
      await s.film({ state: "attention", error: render.error });
      return false;
    }
  }
  return (await s.load()).shots.every(shot => shot.direction?.scene_render?.state === "ready" && shot.direction.scene_render.video_path);
}
