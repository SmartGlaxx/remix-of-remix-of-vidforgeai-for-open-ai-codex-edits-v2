import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { admin, serviceKey, loadFilm, filmServices, kick } from "../_shared/filmRuntime.ts";
import { pendingExtraction } from "../_shared/filmWorkflow.ts";
import { advanceFilm } from "../_shared/filmEngine.ts";
import { prepareFilm } from "../_shared/filmPreparation.ts";
import { preparationServices } from "../_shared/filmPreparationRuntime.ts";
import { rateLimitDelay } from "../_shared/filmRateLimit.ts";
import { advanceFilmTakes } from "../_shared/filmTakeRuntime.ts";
import { ACTIVE_TAKE_STATES } from "../_shared/filmEditing.ts";

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const cronFailure = authenticateCronRequest(request);
  if (cronFailure && request.headers.get("Authorization") !== `Bearer ${serviceKey}`) return new Response("Unauthorized", { status: 401, headers: corsHeaders });
  const body = await request.json().catch(() => ({}));
  const regularIds = body.id && /^[0-9a-f-]{36}$/i.test(body.id) ? [] : ((await admin.from("character_films").select("id").in("state", ["preparing", "running", "assembling"]).order("updated_at").limit(2)).data ?? []).map(row => row.id);
  const editIds = body.id ? [] : ((await admin.from("character_film_takes").select("film_id").in("state", [...ACTIVE_TAKE_STATES]).limit(5)).data ?? []).map(row => row.film_id);
  const ids: string[] = body.id && /^[0-9a-f-]{36}$/i.test(body.id) ? [body.id] : [...new Set([...regularIds, ...editIds])].slice(0, 5);
  let processed = 0;
  for (const id of ids) {
    let cooldown = 0;
    const token = crypto.randomUUID();
    const { data: claimed } = await admin.rpc("claim_character_film", { p_id: id, p_token: token });
    if (!claimed) continue;
    try {
      const { film } = await loadFilm(id);
      if (film.state === "preparing") {
        await prepareFilm(preparationServices(id, film.owner_id, request.signal));
        if (film.preparation?.phase === "frames" && film.preparation.authorized) await advanceFilm(filmServices(id, film.owner_id));
      } else if (film.state === "ready") await advanceFilmTakes(id, film.owner_id);
      else await advanceFilm(filmServices(id, film.owner_id));
      processed++;
      // Clear only the warning observed before this successful tick, not a newer failure.
      if (rateLimitDelay(film.error) !== undefined) await admin.from("character_films").update({ error: null, updated_at: new Date().toISOString() }).eq("id", id).eq("error", film.error);
    } catch (error) {
      const { film } = await loadFilm(id);
      const message = error instanceof Error ? error.message.slice(0, 500) : "Worker interrupted; saved attempts will be reconciled, never blindly resubmitted.";
      cooldown = rateLimitDelay(message) ?? 0;
      await admin.from("character_films").update({ ...(film.state === "preparing" ? { state: "attention" } : {}), error: message, updated_at: new Date().toISOString() }).eq("id", id);
    } finally {
      await admin.from("character_films").update({ lease_token: null, lease_until: null }).eq("id", id).eq("lease_token", token);
    }
    const { film, shots } = await loadFilm(id);
    const inFlight = shots.some(shot => ["submitting", "checking", "queued", "generating", "saving"].includes(shot.state));
    const extracting = film.preparation?.camera_mode && pendingExtraction(shots, film.preparation.parallel_shots);
    const { data: activeTakes } = await admin.from("character_film_takes").select("id").eq("film_id", id).in("state", [...ACTIVE_TAKE_STATES]).limit(1);
    if (film.state === "preparing" || film.state === "assembling" && !film.chapters.some(chapter => chapter.state === "queued") || film.state === "running" && (extracting || inFlight || shots.some(shot => shot.state === "pending" && !shot.frame_job_id)) || activeTakes?.length) {
      if (cooldown || (inFlight || extracting || activeTakes?.length) && ["running", "ready"].includes(film.state)) await new Promise(resolve => setTimeout(resolve, Math.max(4000, cooldown)));
      kick(id);
    }
  }
  return Response.json({ processed }, { headers: corsHeaders });
});
