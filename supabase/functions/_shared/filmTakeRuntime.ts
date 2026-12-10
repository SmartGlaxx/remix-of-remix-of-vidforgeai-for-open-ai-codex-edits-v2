import { admin, filmServices, loadFilm } from "./filmRuntime.ts";
import { ACTIVE_TAKE_STATES, shotForTake, type FilmTake } from "./filmEditing.ts";
import type { Shot } from "./filmEngine.ts";

async function saveTake(take: FilmTake, values: Record<string, unknown>) {
  const { error } = await admin.from("character_film_takes").update({
    ...values,
    updated_at: new Date().toISOString(),
  }).eq("id", take.id).eq("owner_id", take.owner_id);
  if (error) throw error;
}

// Retakes render beside the finished film. The authoritative shot and final MP4
// are not changed until the owner accepts a completed candidate.
export async function advanceFilmTakes(id: string, owner: string) {
  const { film, shots } = await loadFilm(id);
  if (film.state !== "ready") return;
  const { data, error } = await admin.from("character_film_takes").select("*")
    .eq("film_id", id).eq("owner_id", owner)
    .in("state", [...ACTIVE_TAKE_STATES]).order("created_at").limit(5);
  if (error) throw error;
  const services = filmServices(id, owner);
  for (const row of data ?? []) {
    const take = row as FilmTake;
    const original = shots.find(shot => shot.id === take.shot_id);
    if (!original || original.state !== "ready" || !original.video_path || original.direction?.still_motion || film.preparation?.camera_mode || film.preparation?.style === "talking") {
      await saveTake(take, { state: "failed", error: "This shot cannot be retaken. Its current film is unchanged." });
      continue;
    }
    const renderShot: Shot = shotForTake(original, take);
    if (take.state === "pending") await saveTake(take, { state: "submitting", error: null });
    try {
      const job = await services.animate(renderShot);
      const candidate = job.state === "ready" && job.video_path;
      await saveTake(take, {
        animation_id: job.id,
        state: candidate ? "candidate" : job.state === "ready" ? "save_failed" : job.state,
        video_path: job.video_path,
        error: candidate ? null : job.state === "ready" ? "The replacement finished without a saved video. The original is unchanged." : job.error,
      });
    } catch (cause) {
      // The request ID remains stable, so the next tick reconciles the same
      // character-animation record rather than creating a duplicate prediction.
      await saveTake(take, {
        state: "checking",
        error: cause instanceof Error ? cause.message.slice(0, 350) : "Replacement status is uncertain; the original take is unchanged.",
      });
    }
  }
}
