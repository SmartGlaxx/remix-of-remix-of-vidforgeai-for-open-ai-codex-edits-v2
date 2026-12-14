import { retiredReviewPhase } from "../_shared/automaticDirection.ts";
import type { Film, Shot } from "../_shared/filmEngine.ts";
import { admin, loadFilm } from "../_shared/filmRuntime.ts";
import { spatialReviewVersion } from "../_shared/spatialReview.ts";

export const retryableFilmStates = ["attention", "billing_paused"];

export async function lockFilm(film: Film & { updated_at: string }, action: "retry" | "delete") {
  const token = crypto.randomUUID();
  const now = new Date();
  const { data, error } = await admin.from("character_films").update({
    ...(action === "delete" ? { state: "deleting" } : {}),
    lease_token: token,
    lease_until: new Date(now.getTime() + 240_000).toISOString(),
    updated_at: now.toISOString(),
  }).eq("id", film.id).eq("owner_id", film.owner_id).eq("state", film.state)
    .eq("updated_at", film.updated_at).or(`lease_until.is.null,lease_until.lt.${now.toISOString()}`)
    .select("id").maybeSingle();
  if (error) throw error;
  return data ? token : null;
}

export async function unlockFilm(id: string, owner: string, token: string) {
  const { error } = await admin.from("character_films").update({ lease_token: null, lease_until: null })
    .eq("id", id).eq("owner_id", owner).eq("lease_token", token);
  if (error) throw error;
}

export async function retryFilm(id: string, owner: string, token: string, confirmed: boolean, capCents?:number) {
  const { film, shots } = await loadFilm(id);
  const preparation = film.preparation;
  const interrupted = preparation?.task && !retiredReviewPhase(preparation);
  const failedShots = shots.filter(shot => shot.state === "failed");
  const chapters = (film.stitch_sections ?? film.chapters ?? []).map(chapter => ({ ...chapter }));
  const assembly = chapters.find(chapter =>
    ["failed", "save_failed"].includes(chapter.state) || chapter.state === "checking" && !chapter.job_id);
  const sceneAssemblies = shots.filter(shot => {
    const render = shot.direction?.scene_render;
    return render && (["failed", "save_failed"].includes(render.state) || render.state === "checking" && !render.job_id);
  });
  if (!confirmed && (film.error?.includes("cost cap") || interrupted || failedShots.length || assembly && !assembly.output_url ||
      sceneAssemblies.some(shot => !shot.direction?.scene_render?.output_url))) {
    return false;
  }

  // A failed save still has an existing provider result. Only an explicitly
  // confirmed failed generation starts a new request for that shot.
  for (const shot of shots) {
    if (shot.state !== "failed" && shot.state !== "save_failed") continue;
    const patch = shot.state === "save_failed" ? { state: "saving", error: null } : {
      state: "pending", started_ms:null, render_ms:null, poll_after:null, poll_failures:0, request_id: crypto.randomUUID(), animation_id: null, video_path: null, error: null,
    };
    const { error } = await admin.from("character_film_shots").update(patch)
      .eq("id", shot.id).eq("film_id", id).eq("owner_id", owner).eq("state", shot.state);
    if (error) throw error;
  }

  if (assembly) {
    assembly.state = "pending";
    delete assembly.error;
    if (!assembly.output_url) delete assembly.job_id;
  }
  for (const shot of sceneAssemblies) {
    const render = { ...shot.direction!.scene_render!, state: "pending" };
    delete render.error;
    if (!render.output_url) delete render.job_id;
    const { error } = await admin.from("character_film_shots").update({
      direction: { ...shot.direction, scene_render: render },
    }).eq("id", shot.id).eq("film_id", id).eq("owner_id", owner);
    if (error) throw error;
  }
  // A confirmed retry can replace failed board attempts. Keep spent units
  // counted, and leave the independent monetary reservation cap in force.
  if (confirmed && interrupted && preparation?.schedule && preparation.budget) {
    const tasks = preparation.activeTasks ?? [preparation.task ?? ""];
    const budget = { ...preparation.budget };
    budget.max_image_calls += tasks.filter(name => /^(start |end |opening frame |ending frame |generating reference)/.test(name)).length;
    budget.max_check_calls += tasks.filter(name => /^(reference scene inspection|localizing movement|spatial review )/.test(name)).length;
    // Only an explicitly confirmed retry can buy a replacement. Never
    // overwrite either side of a shared boundary or replan completed shots.
    if (preparation.spatial_version && preparation.spatial_rejections &&
        preparation.spatial_review_version === spatialReviewVersion) {
      const revisions = { ...preparation.spatial_revisions };
      for (const [path, correction] of Object.entries(preparation.spatial_rejections)) {
        const original = Object.keys(revisions).find(key => revisions[key].path === path) ?? path;
        revisions[original] = { path: original.replace(/\.png$/, "-"+crypto.randomUUID()+".png"), correction };
        budget.max_image_calls++;
        budget.max_check_calls += shots.filter(s => s.board_start_path === path || s.board_end_path === path).length;
      }
      preparation.spatial_revisions = revisions;
    }
    // Re-evaluate existing frames on the first retry after a review policy
    // update. Only a current rejection requires a new image.
    if (preparation.spatial_version) delete preparation.spatial_rejections;
    preparation.budget = budget;
    delete preparation.activeTasks;
  }
  const state = preparation && preparation.phase !== "ready" ? "preparing" : assembly ? "assembling" : "running";
  const { error } = await admin.from("character_films").update({
    state, ...(film.stitch_sections ? {stitch_sections:chapters}:{chapters}), ...(confirmed && capCents && film.cap_cents && capCents>film.cap_cents ? {cap_cents:capCents} : {}), error: null, updated_at: new Date().toISOString(),
    ...(interrupted ? { preparation: { ...preparation, task: null } } : {}),
  }).eq("id", id).eq("owner_id", owner).eq("lease_token", token);
  if (error) throw error;
  return true;
}

async function removeFiles(bucket: string, paths: (string | null | undefined)[]) {
  const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  for (let offset = 0; offset < unique.length; offset += 100) {
    const { error } = await admin.storage.from(bucket).remove(unique.slice(offset, offset + 100));
    if (error) throw new Error("Could not remove saved video files. Try Delete again.");
  }
}

export async function deleteFilm(film: Film, shots: Shot[], token: string) {
  const { id, owner_id: owner } = film;
  const prefix = `${owner}/film-${id}-`;
  const { data: takes, error: takeError } = await admin.from("character_film_takes")
    .select("animation_id").eq("film_id", id).eq("owner_id", owner);
  if (takeError) throw takeError;
  const finalPaths = [film.final_video_path, ...(film.output_history ?? []), ...shots.flatMap(shot => [
    shot.direction?.scene_render?.video_path,
    shot.direction?.scene_render && prefix + shot.direction.scene_render.key + ".mp4",
  ]), ...[...(film.chapters ?? []),...(film.stitch_sections ?? [])].flatMap(chapter => [
    chapter.video_path,
    /^(chapter-\d+|section-\d+|final)$/.test(chapter.key) ? prefix + chapter.key + ".mp4" : undefined,
  ])].filter(path => path?.startsWith(prefix) && path.endsWith(".mp4"));

  const boardPrefixes = [`${owner}/boards/scene-${id}-`, ...shots.map(shot => `${owner}/boards/${shot.id}-`)];
  const boardPaths = [
    ...Object.keys(film.preparation?.spatial_boards ?? {}),
    ...(film.scenes ?? []).map(scene => scene.reference_path),
    ...(film.preparation?.edits ?? []).map(edit => edit.target),
    film.preparation?.located_ending?.target,
    ...shots.flatMap(shot => [shot.board_start_path, shot.board_end_path]),
  ].filter(path => path !== film.image_path && boardPrefixes.some(prefix => path?.startsWith(prefix)));
  const ownedNarration = [...(film.stitch_sections ?? []).filter(a=>a.key.startsWith("section-")).map(a=>`${owner}/narration-${id}-${a.key}.wav`),...(film.narration ?? []).map(track => track.path),
    ...shots.flatMap(shot => shot.direction?.scene_audio ? [shot.direction.scene_audio.path] : [])]
    .filter(path => path.startsWith(`${owner}/narration-${id}-`));
  const ownedMusic = film.music_path?.startsWith(`${owner}/${id}/music-`) ? [film.music_path] : [];
  await removeFiles("film-media", [...finalPaths, ...ownedNarration, ...ownedMusic]);
  await removeFiles("character-inputs", [
    ...boardPaths,
    ...shots.map(shot => shot.direction?.chain && `${prefix}chain-${shot.request_id}.png`),
    ...shots.map(shot => `${prefix}frame-${shot.index}.jpg`),
  ]);
  // Only remove outputs for attempts linked to this film. Uploaded reference
  // images and narration can be reused in other films.
  await removeFiles("videos", [...shots.flatMap(shot => shot.animation_id ? [`${owner}/character-${shot.animation_id}.mp4`] : []),
    ...(takes ?? []).flatMap(take => take.animation_id ? [`${owner}/character-${take.animation_id}.mp4`] : [])]);

  const { error } = await admin.from("character_films").delete()
    .eq("id", id).eq("owner_id", owner).eq("state", "deleting").eq("lease_token", token);
  if (error) throw new Error("Could not remove the video record. Try Delete again.");
}
