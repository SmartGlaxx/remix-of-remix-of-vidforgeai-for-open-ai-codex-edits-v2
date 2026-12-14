import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { startFilmWarmup } from "../_shared/filmWarmup.ts";
import { prepareIndependent } from "../_shared/parallelPreparation.ts";
import { clipProgress } from "../_shared/filmLimits.ts";
import { currentLimits, admin, serviceKey, loadFilm, filmServices, kick } from "../_shared/filmRuntime.ts";
import { pendingExtraction } from "../_shared/filmWorkflow.ts";
import { advanceFilm } from "../_shared/filmEngine.ts";
import { prepareFilm } from "../_shared/filmPreparation.ts";
import { preparationServices } from "../_shared/filmPreparationRuntime.ts";
import { rateLimitDelay } from "../_shared/filmRateLimit.ts";
import { advanceFilmTakes } from "../_shared/filmTakeRuntime.ts";
import { ACTIVE_TAKE_STATES } from "../_shared/filmEditing.ts";

// Waiting on external GPU jobs: poll less often to cut self-invocations and database reads.
const WAIT_POLL_MS = 12000;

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
      const { film, shots } = await loadFilm(id);
      const services = filmServices(id, film.owner_id, token);
      const p = film.preparation;
      if (film.state === "preparing") {
        if (p?.schedule && p.auto_reference && !p.warmup_started_at && film.image_path &&
            !film.image_path.endsWith("/awaiting-illustration.png")) {
          await services.film({warmup_id:"starting",preparation:{...p,warmup_started_at:Date.now()}});
          startFilmWarmup(id,film.owner_id,film.image_path);
        }
        const prep = preparationServices(id, film.owner_id, request.signal, token, film);
        if (p?.schedule === "speed" && ["direction","frames"].includes(p.phase)) {
          if (p.authorized && p.phase === "frames") {
            await advanceFilm(services);
            if ((await services.load()).film.state !== "preparing") continue;
          }
          await prepareIndependent(prep,film,shots,currentLimits(p.maxParallelShots),(poll)=>advanceFilm(services,!poll));
        } else {
          await prepareFilm(prep);
        }
        if (p?.phase === "frames" && p.authorized) await advanceFilm(services,p.schedule==="speed");
      } else if (film.state === "ready") await advanceFilmTakes(id, film.owner_id);
      else await advanceFilm(services);
      const snapshot = await loadFilm(id);
      const state = snapshot.film.state;
      const now = Date.now();
      const prep = snapshot.film.preparation;
      if (prep) console.info("Character film progress", id, state, JSON.stringify({
        ...clipProgress(snapshot.shots,now), reservedCents:snapshot.film.reserved_cents,
        boardElapsedMs:prep?.boardsStartedAt && now-prep.boardsStartedAt,
        assemblyElapsedMs:prep?.assemblyStartedAt && now-prep.assemblyStartedAt,
      }));
      processed++;
      // Clear only the warning observed before this successful tick, not a newer failure.
      if (rateLimitDelay(film.error) !== undefined) await admin.from("character_films").update({ error: null, updated_at: new Date().toISOString() }).eq("id", id).eq("error", film.error);
    } catch (error) {
      const { film } = await loadFilm(id);
      if (["attention","billing_paused","stopped"].includes(film.state)) continue;
      const message = error instanceof Error ? error.message.slice(0, 500) : "Worker interrupted; saved attempts will be reconciled, never blindly resubmitted.";
      cooldown = rateLimitDelay(message) ?? 0;
      await admin.from("character_films").update({ ...(film.state==="preparing" || !cooldown && ["running","assembling"].includes(film.state) ? { state: "attention" } : {}), error: message, updated_at: new Date().toISOString() }).eq("id", id).eq("lease_token",token).eq("state",film.state);
    } finally {
      await admin.from("character_films").update({ lease_token: null, lease_until: null }).eq("id", id).eq("lease_token", token);
    }
    const { film, shots } = await loadFilm(id);
    const inFlight = shots.some(shot => ["submitting", "checking", "queued", "generating", "saving"].includes(shot.state));
    const extracting = film.preparation?.camera_mode && pendingExtraction(shots, film.preparation.parallel_shots);
    const { data: activeTakes } = await admin.from("character_film_takes").select("id").eq("film_id", id).in("state", [...ACTIVE_TAKE_STATES]).limit(1);
    if (["preparing","running","assembling"].includes(film.state) || activeTakes?.length) {
      const waiting = film.state === "assembling" && (film.stitch_sections ?? film.chapters).some(c=>c.state==="queued")
        || film.state === "running" && (film.stitch_sections?.some(c=>c.state==="queued") || inFlight || extracting || shots.some(shot =>
          shot.frame_job_id && !shot.frame_path || shot.direction?.scene_render?.state==="queued"))
        || activeTakes?.length;
      if (cooldown || waiting) await new Promise(resolve => setTimeout(resolve,cooldown ? Math.max(4000,cooldown) : WAIT_POLL_MS));
      kick(id);
    }
  }
  return Response.json({ processed }, { headers: corsHeaders });
});
