import { platformIds } from "../_shared/monetizationPlatforms.ts";
import { classicHookKey, queueClassicHook } from "../_shared/classicHookCheck.ts";
import { productionHookPlanSchema } from "../_shared/productionHookSchema.ts";
import { narrationEmotions } from "../_shared/narrationEmotion.ts";
import { CHARACTER_CLIP_SECONDS } from "../_shared/characterVideo.ts";
import { NARRATION_FPS } from "../_shared/narratedCuts.ts";
import { animationDensities, filmImagePrompt, mixedBudget } from "../_shared/characterCreative.ts";
import { generateAndStore } from "../_shared/openai-image.ts";
/// <reference types="jsr:@supabase/functions-js/edge-runtime.d.ts" />
import { deleteFilm, lockFilm, retryFilm, retryableFilmStates, unlockFilm } from "./manage.ts";
import type { Film } from "../_shared/filmEngine.ts";
// Client API for the long-film workflow. Video requires explicit authorization.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { MIN_FILM_SECONDS, MAX_FILM_SECONDS, planCharacterFilm } from "../_shared/characterFilmPlan.ts";
import { assemblies, draftDirections, narrationMismatch, narrationSeconds, SAMPLE_SCRIPT } from "../_shared/filmWorkflow.ts";
import { ownsImage } from "../_shared/prunaContract.ts";
import { clipProgress } from "../_shared/filmLimits.ts";
import { currentLimits, admin, kick, loadFilm, serviceKey, signed } from "../_shared/filmRuntime.ts";

import { openingTag, tightRegion } from "../_shared/frameMask.ts";
import { locateMovement } from "../_shared/filmPreparationRuntime.ts";
import { drawFrame } from "../_shared/shotBoard.ts";
import { sharesBoundary, assertPreparedShot, automaticBudget, retiredReviewPhase } from "../_shared/automaticDirection.ts";
import { ACTIVE_TAKE_STATES, canRetakeFilmNarration, existingTakeNarration, replacementDirection, restartFilmAssembly, validFilmMusicPath } from "../_shared/filmEditing.ts";

import { continuityTransitions } from "../_shared/continuityTransition.ts";
import { characterImageStyle, type CharacterImageStyleId } from "../_shared/characterImageStyles.ts";
import { characterStyleReference } from "../_shared/characterStyleReference.ts";

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const imageStyleSchema = z.custom<CharacterImageStyleId>(id => Boolean(characterImageStyle(id))).optional();

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("generate_image"), request_id: z.string().uuid(), prompt: z.string().trim().min(3).max(4500), talking: z.boolean().optional(), image_style: imageStyleSchema }),
  z.object({ action: z.literal("prepare") }),
  z.object({ action: z.literal("list") }),
  z.object({ action: z.literal("add_image"), id:z.string().uuid(), path:z.string().max(250) }),
  z.object({ action: z.literal("status"), id: z.string().uuid() }),
  z.object({ action: z.literal("plan"), hook_plan:z.unknown().optional(), request_id: z.string().uuid(), script: z.string().trim().min(1).max(20000), seconds: z.number().int().min(MIN_FILM_SECONDS).max(MAX_FILM_SECONDS), image_path: z.string().max(250), audio_mode: z.enum(["native", "uploaded"]) }),
  z.object({ action: z.literal("create"), monetizationPlatform: z.enum(platformIds).optional(), hook_plan:z.unknown().optional(), continuity_transition:z.enum(continuityTransitions).optional(), schedule:z.enum(["speed","quality"]).optional(), maxParallelShots:z.number().int().positive().optional(), cap_cents:z.number().int().min(4).max(1000000).optional(), request_id: z.string().uuid(), script: z.string().trim().max(20000), topic: z.string().trim().max(300), prompt: z.string().trim().max(4500).optional(), seconds: z.number().int().min(MIN_FILM_SECONDS).max(MAX_FILM_SECONDS), image_path: z.string().max(250), asset_paths:z.array(z.string().max(250)).max(24).optional(), image_prompt:z.string().trim().max(4500).optional(), image_style:imageStyleSchema, style:z.enum(["animated","mixed","talking"]).optional(), animation_density:z.number().refine(value => animationDensities.some(v => v === value)).optional(), audio_mode: z.enum(["native", "uploaded"]), prepare_only: z.boolean().optional(), voice_emotion:z.enum(narrationEmotions).optional(), narrator_voice:z.string().regex(/^(?:eleven_[A-Za-z0-9_-]{1,100}|stock_[a-z0-9_]{1,80})$/).optional(), camera_mode: z.enum(["automatic", "static", "moving"]).optional() }),
  z.object({ action:z.literal("board_frame"), id:z.string().uuid(), side:z.enum(["start","end"]) }),
  z.object({ action: z.literal("update_shot"), id: z.string().uuid(), line: z.string().trim().max(600).optional(), purpose: z.string().trim().max(300).optional(), visual: z.string().trim().max(2200).optional(), direction: z.string().trim().max(600).optional(), transition: z.enum(["cut", "continue"]).optional() }),
  z.object({ action: z.literal("generate"), id: z.string().uuid() }),
  z.object({ action: z.literal("retry"), cap_cents:z.number().int().min(4).max(1000000).optional(), id: z.string().uuid(), ack_uncertain: z.boolean().optional() }),
  z.object({ action: z.literal("delete"), id: z.string().uuid() }),
  z.object({ action: z.literal("stop"), id: z.string().uuid() }),
  z.object({ action: z.literal("resume"), id: z.string().uuid() }),
  z.object({ action: z.literal("retry_stitch"), id: z.string().uuid() }),
  z.object({ action: z.literal("retake"), shot_id: z.string().uuid() }),
  z.object({ action: z.literal("start_retake"), shot_id: z.string().uuid(), request_id: z.string().uuid(), direction: z.string().trim().max(600), emotion:z.enum(narrationEmotions).optional(), confirm_paid: z.literal(true) }),
  z.object({ action: z.literal("accept_take"), take_id: z.string().uuid() }),
  z.object({ action: z.literal("discard_take"), take_id: z.string().uuid() }),
  z.object({ action: z.literal("retry_take"), take_id: z.string().uuid() }),
  z.object({ action: z.literal("restore_take"), take_id: z.string().uuid() }),
  z.object({ action: z.literal("music"), id: z.string().uuid(), path: z.string().max(250).nullable() }),
  z.object({ action: z.literal("narration"), id: z.string().uuid(), chapter: z.number().int().min(0).max(15), path: z.string().max(250), seconds: z.number().int().min(1).max(600) }),
]);

function titleOf(script: string) {
  return script.trim().split(/\s+/).slice(0, 8).join(" ").slice(0, 80);
}

// The newest illustration this owner actually owns, so a ready draft never points at foreign media.
async function latestImage(owner: string) {
  const { data: job } = await admin.from("character_animation_jobs").select("image_path").eq("owner_id", owner).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (typeof job?.image_path === "string" && ownsImage(owner, job.image_path)) return job.image_path;
  const { data: files } = await admin.storage.from("character-inputs").list(owner, { limit: 1, sortBy: { column: "created_at", order: "desc" } });
  const name = files?.[0]?.name;
  return typeof name === "string" && ownsImage(owner, `${owner}/${name}`) ? `${owner}/${name}` : "";
}

async function insertFilm(owner: string, values: { script: string; seconds: number; image_path: string; audio_mode: string; request_id: string; hook_plan?: unknown }, chained = false) {
  const plan = planCharacterFilm(values.seconds, chained);
  const { data: film, error } = await admin.from("character_films").insert({
    owner_id: owner, request_id: values.request_id, title: titleOf(values.script), script: values.script,
    seconds: values.seconds, image_path: values.image_path, audio_mode: values.audio_mode,
    ...(values.hook_plan ? {hook_plan:values.hook_plan} : {}),
    chapters: assemblies(values.seconds, chained), state: "draft", estimated_usd: plan.estimatedUsd,
  }).select().single();
  if (error) throw error;
  const directions = draftDirections(values.script, values.seconds, values.image_path, chained);
  const { error: shotError } = await admin.from("character_film_shots").insert(directions.map(d => ({
    film_id: film.id, owner_id: owner, index: d.index, chapter: d.chapter, duration: d.duration,
    line: d.line, purpose: d.purpose, visual: d.visual, action: d.action, transition: d.transition, image_path: d.image_path,
  })));
  if (shotError) throw shotError;
  return film.id as string;
}

async function present(id: string) {
  const { film, shots } = await loadFilm(id);
  const ids = shots.flatMap(shot => shot.animation_id ? [shot.animation_id] : []);
  const {data: attempts} = ids.length ? await admin.from("character_animation_jobs").select("id,settings").eq("owner_id",film.owner_id).in("id",ids) : {data:[]};
  const reasons = new Map((attempts ?? []).map(job => [job.id,job.settings?.failover?.reason]));
  const chapters = film.stitch_sections ?? film.chapters ?? [];
  const real = chapters.filter(a => a.key !== "final");
  const current = chapters.find(a => a.state !== "ready");
  const talking = film.preparation?.style === "talking";
  const saved = talking ? real.filter(chapter=>chapter.state==="ready").length
    : shots.filter(s => (s.state === "ready" && s.video_path) || s.direction?.still_motion && s.board_start_path).length;
  const phase = film.state === "draft" ? (film.preparation?.phase === "ready" ? "Ready to render" : "Draft") : film.state === "preparing" ? ({script:"Writing narration",scene:"Inspecting the reference scene",direction:"Directing scenes",frames:film.preparation?.camera_mode?"Preparing paired frames":film.preparation?.shot_style?"Preparing scene images":"Preparing paired frames",review:film.preparation?.shot_style?"Checking scene images":"Checking continuity",replan:"Replanning the action",ready:"Ready to render"}[film.preparation?.phase ?? "direction"]) : film.state === "stopped" ? "Paused" : film.state === "attention" ? "Needs attention" : film.state === "ready" ? "Finished" : film.state === "assembling" ? (current?.key === "final" ? "Saving final film" : "Assembling chapters") : "Generating clips";
  const playback = async (path?: string | null) => {
    if (!path) return null;
    if (path.includes(`film-${film.id}-`)) return signed("film-media", path).catch(() => null);
    return admin.storage.from("videos").getPublicUrl(path).data.publicUrl;
  };
  const final_video_url = film.final_video_path ? await signed("film-media", film.final_video_path).catch(() => null) : null;
  let hook_check: unknown;
  if (film.final_video_path && film.hook_plan) {
    const path = film.final_video_path;
    try {
      const {data} = await admin.from("joined_film_hook_checks").select("state,report").eq("owner_id",film.owner_id)
        .eq("stitch_id",classicHookKey(path)).maybeSingle();
      if (data) hook_check = data;
      else if (film.state === "ready") {
        EdgeRuntime.waitUntil(queueClassicHook(admin,film,path,shots).catch(()=>{}));
        hook_check = {state:"pending"};
      }
    } catch { /* Delivery uses the film's own saved storage path. */ }
  }
  const assets = [...new Set([film.image_path, ...(film.preparation?.asset_paths ?? [])])].filter((path): path is string =>
    !!path && ownsImage(film.owner_id,path) && !path.includes("awaiting-illustration"));
  const asset_paths = assets.map(path => ({path}));
  const { data: takeRows, error: takeError } = await admin.from("character_film_takes").select("*").eq("film_id", id).eq("owner_id", film.owner_id).order("created_at");
  if (takeError) throw takeError;
  const takes = await Promise.all((takeRows ?? []).map(async take => ({
    ...take, video_url: await playback(take.video_path),
    audio_url: take.narration?.path ? await signed("film-media", take.narration.path).catch(() => null) : null,
  })));
  return {
    film: { ...film, asset_paths, planned_seconds: film.preparation?.expressive_narration && shots.every(shot => shot.direction?.narration_frames)
      ? Math.round(shots.reduce((total, shot) => total + shot.direction!.narration_frames!, 0) / NARRATION_FPS) : film.preparation?.narrated && film.narration.length && film.preparation.phase==="ready" ? Math.round(film.narration.reduce((total, track) => total + track.seconds, 0)) : shots.reduce((total, shot) => total + shot.duration, 0), estimated_usd: Number(film.estimated_usd), final_video_url, mismatch: narrationMismatch(film.script ?? "", film.seconds), spoken_seconds: Math.round(narrationSeconds(film.script ?? "")) },
    shots: await Promise.all(shots.map(async shot=>({...shot,video_url:await playback(shot.video_path),image_url:shot.board_start_path ? await signed("character-inputs", shot.board_start_path).catch(() => null) : null,fallback:shot.animation_id ? reasons.get(shot.animation_id) : undefined}))),
    takes,
    ...(hook_check ? {hook_check} : {}),
    progress: { ...clipProgress(shots), ceiling:currentLimits().clips, saved, total: talking ? real.length : shots.length, chapter: current && current.key !== "final" ? real.findIndex(a => a.key === current.key) + 1 : real.length, chapters: real.length, phase },
  };
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    // RunPod notifies assembly completion here; the job ID must already belong to this film.
    const callback = new URL(request.url).searchParams.get("callback");
    if (callback) {
      if (!/^[0-9a-f-]{36}$/i.test(callback)) return json({ error: "Unknown assembly callback." }, 404);
      const body = await request.json().catch(() => ({}));
      const job_id = typeof body?.id === "string" ? body.id : "";
      const { film, shots } = await loadFilm(callback).catch(() => ({ film: null as never, shots:[] }));
      if (!film || !job_id || (!film.stitch_sections?.some(a=>a.job_id===job_id) && !film.chapters.some(a => a.job_id === job_id) && !shots.some(s=>s.direction?.scene_render?.job_id===job_id))) return json({ ok: true });
      kick(callback);
      return json({ ok: true });
    }

    const bearer = request.headers.get("Authorization")?.replace(/^Bearer /i, "");
    if (!bearer) return json({ error: "Sign in to create a film." }, 401);
    const { data: { user }, error: authError } = await admin.auth.getUser(bearer);
    if (authError || !user) return json({ error: "Sign in to create a film." }, 401);
    const parsed = schema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return json({ error: "Choose a duration from 30 to 1,800 whole seconds and supply the film details." }, 400);
    const body = parsed.data;
    const owner = user.id;

    if (body.action === "generate_image") {
      const bucket = admin.storage.from("character-inputs");
      const path = `${owner}/image-${body.request_id}.png`;
      if ((await bucket.info(path)).data) return json({ asset:{ path, url:await signed("character-inputs",path,3600) } });
      const marker = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM/0AAAAASUVORK5CYII="),c=>c.charCodeAt(0));
      const intent = await bucket.upload(`${owner}/image-intents/${body.request_id}.png`,marker,{contentType:"image/png",upsert:false});
      if (intent.error) return json({error:"This image request already started or could not be reserved. Check your saved images before submitting a new request."},409);
      const imageStyle = body.talking ? undefined : characterStyleReference(body.image_style);
      const result = await generateAndStore(filmImagePrompt(body.prompt,body.talking === true),"16:9","character-inputs",owner,"medium",undefined,path,imageStyle);
      if (!result.ok) return json({error:result.error},502);
      return json({asset:{path,url:result.url}});
    }
    if (body.action === "prepare") {
      const { data: draft } = await admin.from("character_films").select("id").eq("owner_id", owner).eq("state", "draft").order("created_at", { ascending: false }).limit(1).maybeSingle();
      const id = draft?.id ?? await insertFilm(owner, { script: SAMPLE_SCRIPT, seconds: 30, image_path: await latestImage(owner) || `${owner}/awaiting-illustration.png`, audio_mode: "native", request_id: crypto.randomUUID() });
      return json(await present(id));
    }
    if (body.action === "list") {
      const { data, error } = await admin.from("character_films").select("id,state,seconds,estimated_usd,title,created_at").eq("owner_id", owner).order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return json({ films: data ?? [] });
    }
    if (body.action === "status") {
      const { data: owned } = await admin.from("character_films").select("id").eq("id", body.id).eq("owner_id", owner).maybeSingle();
      if (!owned) return json({ error: "Film not found." }, 404);
      return json(await present(body.id));
    }
    if (body.action === "plan" || body.action === "create") {
      const automaticReference = body.action==="create" && !body.image_path;
      const imagePath = automaticReference ? `${owner}/awaiting-illustration.png` : body.image_path;
      if (!automaticReference) {
        if (!ownsImage(owner, imagePath)) return json({ error: "Choose an image you own." }, 400);
        if (!(await admin.storage.from("character-inputs").info(imagePath)).data) return json({ error: "The selected image is unavailable." }, 400);
      }
      if (body.action==="create" && body.asset_paths?.some(path => !ownsImage(owner,path))) return json({error:"Choose your own images."},400);
      const { data: duplicate } = await admin.from("character_films").select("id").eq("request_id", body.request_id).eq("owner_id",owner).maybeSingle();
      if (duplicate) return json(await present(duplicate.id));
      if(body.action==="create" && !body.script && !body.topic && !body.prompt)return json({error:"Enter a topic or script."},400);
      if(body.action==="create" && body.audio_mode==="uploaded")return json({error:"Plan a draft and attach chapter narration before creating the video."},400);
      const schedule = body.action==="create" && body.style!=="talking"
        ? "speed" : undefined;
      const shortChapters = !!schedule;
      const hookPlan = body.hook_plan ? productionHookPlanSchema.safeParse(body.hook_plan) : undefined;
      const id = await insertFilm(owner, { ...(hookPlan?.success ? {hook_plan:hookPlan.data} : {}), script: body.script || (body.action==="create"?(body.topic || body.prompt || ""):""), seconds: body.seconds, image_path: imagePath, audio_mode: body.audio_mode, request_id: body.request_id }, shortChapters);
      if(body.action==="create"){
        const style = body.style ?? "animated";
        const imageStyle = style === "talking" ? undefined : body.image_style;
        const imagePolicy = schedule === "speed" && style === "animated" ? "independent" : "economy";
        const budget = style === "talking" ? { max_image_calls:0,image_calls:0,max_video_clips:0,max_check_calls:0,check_calls:0 }
          : style === "mixed" ? mixedBudget(body.seconds) : automaticBudget(body.seconds,imagePolicy);
        if (imagePolicy !== "independent") budget.max_image_calls += Number(automaticReference);
        const {clips:maxParallelShots,sections} = currentLimits(body.maxParallelShots);
        // Freeze section boundaries on creation, including across retries.
        const sectionCount = schedule==="speed" && style==="animated" && Deno.env.get("FILM_SECTION_STITCH")!=="false"
          ? Math.min(sections,Math.ceil(body.seconds/30)) : undefined;
        const cap_cents = style==="talking" ? null : body.cap_cents ?? (50+budget.max_video_clips*40);

        const {error}=await admin.from("character_films").update({state:"preparing",cap_cents,preparation:{style,schedule,...(body.monetizationPlatform ? {monetizationPlatform:body.monetizationPlatform} : {}),clip_seconds:schedule ? CHARACTER_CLIP_SECONDS : undefined,maxParallelShots,sectionCount,scene_narration:style !== "talking" ? true : undefined,expressive_narration:style !== "talking" ? true : undefined,voice_emotion:body.voice_emotion,narrator_voice:body.narrator_voice,animation_density:style==="mixed" ? body.animation_density ?? 20 : undefined,auto_reference:automaticReference,image_style:imageStyle,image_prompt:automaticReference || imagePolicy === "independent" || imageStyle ? body.image_prompt : undefined,asset_paths:body.asset_paths,parallel_shots:schedule ? true : undefined,narrated:true,phase:body.script?"scene":"script",chapter:0,authorized:style!=="talking" && body.prepare_only===false,shot_style:"cuts",image_policy:imagePolicy,topic:body.topic,prompt:body.prompt,budget},estimated_usd:budget.max_video_clips*0.08}).eq("id",id).eq("owner_id",owner);
        if(error)throw error;
        kick(id);
      }
      return json(await present(id));
    }

    // Every remaining action re-checks ownership before touching a row.
    // Shot-scoped actions resolve their parent film first, so a foreign shot ID can never reach another owner's row.
    const shotParent = (body.action === "update_shot" || body.action === "board_frame") ? body.id : (body.action === "retake" || body.action === "start_retake") ? body.shot_id : "";
    let filmId = shotParent ? "" : "id" in body ? body.id : "";
    if (shotParent) {
      const { data: shot } = await admin.from("character_film_shots").select("film_id").eq("id", shotParent).eq("owner_id", owner).maybeSingle();
      if (shot) filmId = shot.film_id;
    }
    if (body.action === "accept_take" || body.action === "discard_take" || body.action === "restore_take" || body.action === "retry_take") {
      const { data: take } = await admin.from("character_film_takes").select("film_id").eq("id", body.take_id).eq("owner_id", owner).maybeSingle();
      if (take) filmId = take.film_id;
    }
    const { data: filmRow } = filmId ? await admin.from("character_films").select().eq("id", filmId).eq("owner_id", owner).maybeSingle() : { data: null };
    if (!filmRow) return json({ error: "Film not found." }, 404);
    const film = filmRow as Film & { updated_at: string };

    if (body.action === "add_image") {
      if (film.state !== "draft" || !film.preparation) return json({error:"Open a prepared draft to add images."},409);
      if (!ownsImage(owner,body.path) || !(await admin.storage.from("character-inputs").info(body.path)).data) {
        return json({error:"This image is unavailable."},400);
      }
      const asset_paths = [...new Set([...(film.preparation.asset_paths ?? []),body.path])];
      if (asset_paths.length > 24) return json({error:"This film can hold up to 24 extra images."},400);
      const { data, error } = await admin.from("character_films").update({
        preparation:{...film.preparation,asset_paths}, updated_at:new Date().toISOString(),
      }).eq("id",film.id).eq("owner_id",owner).eq("state","draft").eq("updated_at",film.updated_at).select("id").maybeSingle();
      if (error) throw error;
      if (!data) return json({error:"The draft changed while saving the image."},409);
      return json(await present(film.id));
    }
    if (body.action === "retry" || body.action === "delete") {
      if (body.action === "retry" && !retryableFilmStates.includes(film.state)) {
        return json({ error: "Only videos that need attention can be retried." }, 409);
      }
      const token = await lockFilm(film, body.action);
      if (!token) return json({ error: "A step is still running or the video changed. Try again shortly." }, 409);
      try {
        if (body.action === "delete") {
          const { film: current, shots } = await loadFilm(film.id);
          await deleteFilm(current, shots, token);
        } else if (!await retryFilm(film.id, owner, token, body.ack_uncertain === true, body.cap_cents)) {
          return json({
            error: "Retrying this step may incur another charge. Saved clips will be reused.",
            requires_confirmation: true, cap_cents:film.cap_cents,
          }, 200);
        }
      } finally {
        await unlockFilm(film.id, owner, token);
      }
      if (body.action === "retry") kick(film.id);
      return json({ ok: true });
    }
    if (film.state === "deleting") return json({ error: "This film is being deleted." }, 409);


    if (film.preparation?.camera_mode && ["board_frame", "update_shot", "retake"].includes(body.action)) {
      return json({error:"Prepare a new draft to change approved chained shots. The saved film and its original takes are retained."},409);
    }
    if(body.action==="board_frame"){
      if(film.state!=="draft") return json({error:"Only drafts can generate storyboard frames"},409);
      const {shots}=await loadFilm(film.id);
      const shot=shots.find(s=>s.id===body.id);
      if(!shot)return json({error:"Shot not found"},404);
      const previous=shots.find(s=>s.index===shot.index-1);
      const root=owner+"/boards/";
      // Include the shot direction and source in the key so edits produce a fresh board.
      const revision=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([film.image_path,shot.visual,shot.action,shot.line,shot.transition,previous?.id])));
      const tag=Array.from(new Uint8Array(revision).slice(0,8),v=>v.toString(16).padStart(2,"0")).join("");
      const base=root+shot.id+"-"+tag;
      const start=base+"-start.png";
      let end = "";
      if(body.side==="start"){
        const prompt = shot.visual + " Show the opening pose immediately before this action: " + shot.action;
        const imageStyle = characterStyleReference(film.preparation?.image_style);
        if (film.preparation?.image_policy === "independent") {
          const bucket = admin.storage.from("character-inputs");
          if (!(await bucket.info(start)).data) {
            const result = await generateAndStore(prompt, "16:9", "character-inputs", owner, "medium", undefined, start, imageStyle);
            if (!result.ok) return json({ error: result.error }, result.status);
          }
        } else {
          await drawFrame(owner, film.image_path ?? "", start, prompt, undefined, false, imageStyle);
        }
        if(shot.transition==="cut"){
          const {error}=await admin.from("character_film_shots").update({image_path:start,board_start_path:start}).eq("id",shot.id).eq("owner_id",owner);
          if(error)throw error;
        }
        if(shot.transition==="continue"){
          const {error}=await admin.from("character_film_shots").update({board_start_path:start}).eq("id",shot.id).eq("owner_id",owner);
          if(error)throw error;
        }
      } else {
        const opening = shot.board_start_path ?? start;
        end = base + "-end-masked-" + await openingTag(opening) + ".png";
        if (!(await admin.storage.from("character-inputs").info(end)).data) {
          const suggested = shot.direction?.edit_region;
          const region = tightRegion(suggested) ? suggested : await locateMovement(opening, shot);
          await drawFrame(owner, opening, end, shot.visual + " Show the final pose immediately after this action completes: " + shot.action, region, false, characterStyleReference(film.preparation?.image_style));
        }
        const {error}=await admin.from("character_film_shots").update({board_end_path:end}).eq("id",shot.id).eq("owner_id",owner);
        if(error)throw error;
      }
      return json({path:body.side==="start"?start:end,url:await signed("character-inputs",body.side==="start"?start:end)});
    }
    if (body.action === "update_shot") {
      if (film.state !== "draft") return json({ error: "This film has started; retake the shot to change it." }, 409);
      const { data: shot } = await admin.from("character_film_shots").select("id,index").eq("id", body.id).eq("film_id", film.id).maybeSingle();
      if (!shot) return json({ error: "Shot not found." }, 404);
      if(shot.index===0 && body.transition==="continue")return json({error:"The first shot opens the film"},400);
      const values: Record<string, unknown> = {board_start_path:null,board_end_path:null,frame_check:null,image_path:film.image_path};
      for (const key of ["line", "purpose", "visual", "transition"] as const) if (body[key]) values[key] = body[key] as string;
      if (body.direction) values.action = body.direction;
      // Manual direction editing leaves the automatic contract rather than retaining a stale passed review.
      values.direction=null;
      if (Object.keys(values).length) {
        const { error } = await admin.from("character_film_shots").update(values).eq("id", shot.id).eq("film_id", film.id);
        if (error) throw error;
      }
      return json(await present(film.id));
    }
    if (body.action === "generate") {
      if (film.state !== "draft") return json({ error: "This film is already running or finished." }, 409);
      if (!film.image_path || !ownsImage(owner, film.image_path) || film.image_path.includes("awaiting-illustration")) return json({ error: "Upload your character illustration first." }, 400);
      const { data: file } = await admin.storage.from("character-inputs").info(film.image_path);
      if (!file) return json({ error: "Upload your character illustration first." }, 400);
      const {shots}=await loadFilm(film.id);
      if(!film.preparation || film.preparation.phase!=="ready")return json({error:"Prepare the scene-cut draft before video submission."},409);
      for (const [index, shot] of shots.entries()) {
        if (film.preparation.style === "talking") break;
        if (film.preparation.scene_narration && !shot.direction?.scene_audio) {
          return json({ error: "Prepare every scene's narration before starting video generation." }, 409);
        }
        if (film.preparation.camera_mode) {
          const previous = shots[index - 1];
          const parallel = film.preparation.parallel_shots;
          const validBoundary = shot.transition === "cut"
            ? shot.direction?.continuity === "independent" && (!previous || parallel)
            : !!previous && shot.board_start_path === previous.board_end_path &&
              (shot.direction?.continuity === "extracted" || (parallel && sharesBoundary(shot, previous)));
          if (!shot.direction?.chain || !validBoundary) {
            return json({ error:"A shot is missing its approved frame chain. Prepare the draft again." },409);
          }
        }
        if (shot.direction) assertPreparedShot(shot);
      }
      if (film.audio_mode === "uploaded" && film.seconds >= 120 && !(film.narration ?? []).length) return json({ error: "Add the chapter narration audio before generating." }, 400);
      const { error } = await admin.from("character_films").update({ state: "running", error: null, updated_at: new Date().toISOString() }).eq("id", film.id).eq("owner_id", owner).eq("state", "draft");
      if (error) throw error;
      kick(film.id);
      return json(await present(film.id));
    }
    if (body.action === "stop") {
      if (!["preparing", "running", "assembling"].includes(film.state)) return json({ error: "This film is not running." }, 409);
      const { error } = await admin.from("character_films").update({ state: "stopped", error: "Stopped. Clips already generating may still be charged; finished clips are saved.", updated_at: new Date().toISOString() }).eq("id", film.id).eq("owner_id", owner);
      if (error) throw error;
      return json(await present(film.id));
    }
    if (body.action === "resume") {
      if (!["stopped", "attention", "billing_paused"].includes(film.state)) return json({ error: "This film does not need resuming." }, 409);
      if(film.preparation?.task && !retiredReviewPhase(film.preparation))return json({error:"An interrupted preparation request needs reconciliation before resuming. No duplicate request will be sent."},409);
      // Recovery stays inside the original allowance and cannot authorize video.
      const { error } = await admin.from("character_films").update({ state: film.preparation&&film.preparation.phase!=="ready"?"preparing":"running", error: null, updated_at: new Date().toISOString() }).eq("id", film.id).eq("owner_id", owner);
      if (error) throw error;
      kick(film.id);
      return json(await present(film.id));
    }
    if (body.action === "retry_stitch") {
      if (!["attention", "assembling"].includes(film.state)) return json({ error: "No assembly needs retrying." }, 409);
      const chapters = (film.stitch_sections ?? film.chapters ?? []).map(a => ({ ...a }));
      const target = chapters.find(a => ["failed", "save_failed"].includes(a.state) || (a.state === "checking" && !a.job_id));
      if (!target) return json({ error: "No assembly needs retrying." }, 409);
      if (target.state === "save_failed") target.state = "pending";
      else { target.state = "pending"; delete target.job_id; delete target.output_url; }
      const { error } = await admin.from("character_films").update({ ...(film.stitch_sections ? {stitch_sections:chapters}:{chapters}), state: "assembling", error: null, updated_at: new Date().toISOString() }).eq("id", film.id).eq("owner_id", owner);
      if (error) throw error;
      kick(film.id);
      return json(await present(film.id));
    }
    if (body.action === "retake") {
      return json({ error: "Open Edit scenes & music to confirm and review a non-destructive replacement." }, 409);
    }
    if (body.action === "start_retake") {
      if (film.state !== "ready") return json({ error: "The finished film must be ready before starting a replacement." }, 409);
      if (film.preparation?.camera_mode || film.preparation?.style === "talking") return json({ error: "This film does not support per-scene retakes. Its saved film is unchanged." }, 409);
      const { data: shot } = await admin.from("character_film_shots").select().eq("id", body.shot_id).eq("film_id", film.id).eq("owner_id", owner).maybeSingle();
      if (!shot) return json({ error: "Shot not found." }, 404);
      if (body.emotion ? !canRetakeFilmNarration(film, shot) : shot.state !== "ready" || !shot.video_path || shot.direction?.still_motion) {
        return json({ error: body.emotion ? "This scene has no separate saved narration to retake." : "Only saved animated shots can be retaken." }, 409);
      }
      const { data: duplicate } = await admin.from("character_film_takes").select("id,film_id,shot_id").eq("request_id", body.request_id).eq("owner_id", owner).maybeSingle();
      if (duplicate) {
        if (duplicate.film_id !== film.id || duplicate.shot_id !== shot.id) return json({ error: "Use a new request ID for this replacement." }, 409);
        return json(await present(film.id));
      }
      const { data: existing } = await admin.from("character_film_takes").select("id").eq("shot_id", shot.id).in("state", [...ACTIVE_TAKE_STATES, "candidate", "failed", "save_failed"]).limit(1);
      if (existing?.length) return json({ error: "Review or discard this shot's existing replacement before starting another." }, 409);
      const { data: current } = await admin.from("character_film_takes").select("id").eq("shot_id", shot.id).eq("state", "current").maybeSingle();
      const narration = existingTakeNarration(shot);
      if (!current) {
        const original = await admin.from("character_film_takes").insert({
          film_id: film.id, shot_id: shot.id, owner_id: owner, request_id: shot.request_id,
          animation_id: shot.animation_id, state: "current", video_path: shot.video_path ?? shot.direction?.scene_render?.video_path,
          action: shot.action, motion_prompt: shot.direction?.motion_prompt, ...(narration && {narration}),
        });
        if (original.error) throw original.error;
      }
      if (narration) {
        const saved = await admin.from("character_film_takes").update({ narration }).eq("shot_id", shot.id).eq("owner_id", owner)
          .in("state", ["current", "archived"]).is("narration", null);
        if (saved.error) throw saved.error;
      }
      const replacement = body.emotion ? { action:shot.action, motion_prompt:shot.direction?.motion_prompt } : replacementDirection(shot, body.direction);
      const inserted = await admin.from("character_film_takes").insert({
        film_id: film.id, shot_id: shot.id, owner_id: owner, request_id: body.request_id,
        state: "pending", action: replacement.action, motion_prompt: replacement.motion_prompt,
        ...(body.emotion ? { narration:{ emotion:body.emotion } } : narration ? { narration } : {}),
      });
      if (inserted.error) return json({ error: "A replacement is already underway for this shot. Refresh before trying again." }, 409);
      kick(film.id);
      return json(await present(film.id));
    }
    if (body.action === "retry_take") {
      const { data: take } = await admin.from("character_film_takes").select().eq("id", body.take_id).eq("film_id", film.id).eq("owner_id", owner).maybeSingle();
      if (!take) return json({ error: "Replacement not found." }, 404);
      if (take.state !== "save_failed" || !take.animation_id) return json({ error: "Only saving an existing replacement can be retried without another render." }, 409);
      const { error } = await admin.from("character_film_takes").update({ state: "checking", error: null, updated_at: new Date().toISOString() }).eq("id", take.id).eq("state", "save_failed");
      if (error) throw error;
      kick(film.id);
      return json(await present(film.id));
    }
    if (body.action === "discard_take") {
      const { data: take } = await admin.from("character_film_takes").select().eq("id", body.take_id).eq("film_id", film.id).eq("owner_id", owner).maybeSingle();
      if (!take) return json({ error: "Replacement not found." }, 404);
      if (!["candidate", "failed", "save_failed"].includes(take.state)) return json({ error: "This replacement cannot be discarded right now." }, 409);
      const { error } = await admin.from("character_film_takes").update({ state: "discarded", error: null, updated_at: new Date().toISOString() }).eq("id", take.id).eq("state", take.state);
      if (error) throw error;
      return json(await present(film.id));
    }
    if (body.action === "accept_take" || body.action === "restore_take") {
      if (film.state !== "ready") return json({ error: "Wait for the current film update to finish." }, 409);
      const { data: take } = await admin.from("character_film_takes").select().eq("id", body.take_id).eq("film_id", film.id).eq("owner_id", owner).maybeSingle();
      if (!take || !take.video_path) return json({ error: "Saved take not found." }, 404);
      const expected = body.action === "accept_take" ? "candidate" : "archived";
      if (take.state !== expected) return json({ error: body.action === "accept_take" ? "Only a completed replacement can be accepted." : "Only an earlier take can be restored." }, 409);
      const { data: shot } = await admin.from("character_film_shots").select().eq("id", take.shot_id).eq("film_id", film.id).eq("owner_id", owner).maybeSingle();
      if (!shot || shot.state !== "ready" && !canRetakeFilmNarration(film, shot)) return json({ error: "The current shot is unavailable." }, 409);
      const { data: active } = await admin.from("character_film_takes").select("id").eq("shot_id", shot.id).in("state", [...ACTIVE_TAKE_STATES]).limit(1);
      if (active?.length) return json({ error: "Wait for the active replacement to finish." }, 409);
      const archive = await admin.from("character_film_takes").update({ state: "archived", updated_at: new Date().toISOString() }).eq("shot_id", shot.id).eq("state", "current");
      if (archive.error) throw archive.error;
      const selected = await admin.from("character_film_takes").update({ state: "current", error: null, updated_at: new Date().toISOString() }).eq("id", take.id).eq("state", expected).select("id").maybeSingle();
      if (selected.error) throw selected.error;
      if (!selected.data) return json({ error: "This take changed. Refresh and try again." }, 409);
      const recording = take.narration?.path && take.narration?.seconds ? take.narration : undefined;
      const direction = shot.direction ? { ...shot.direction, motion_prompt: take.motion_prompt ?? shot.direction.motion_prompt, scene_render: undefined,
        ...(recording && {
          emotion:recording.emotion, scene_audio:{ path:recording.path, seconds:recording.seconds },
          narration_frames:Math.max(1,Math.round(recording.seconds * NARRATION_FPS)),
        }),
      } : null;
      const updatedShot = await admin.from("character_film_shots").update({
        request_id: take.request_id, animation_id: take.animation_id, video_path: shot.direction?.still_motion ? shot.video_path : take.video_path,
        action: take.action, direction, state: shot.state, error: null,
      }).eq("id", shot.id).eq("state", shot.state);
      if (updatedShot.error) throw updatedShot.error;
      const restarted = restartFilmAssembly(film, shot.chapter);
      const updatedFilm = await admin.from("character_films").update({ ...restarted, final_video_path: film.final_video_path, updated_at: new Date().toISOString() }).eq("id", film.id).eq("owner_id", owner).eq("state", "ready");
      if (updatedFilm.error) throw updatedFilm.error;
      kick(film.id);
      return json(await present(film.id));
    }
    if (body.action === "music") {
      if (film.state !== "ready") return json({ error: "Wait for the current film update to finish." }, 409);
      if (body.path) {
        if (!validFilmMusicPath(owner, film.id, body.path)) return json({ error: "Choose music uploaded to this film." }, 400);
        const { data: file } = await admin.storage.from("film-media").info(body.path);
        if (!file) return json({ error: "The uploaded music is unavailable." }, 400);
        const size = Number(file.metadata?.size ?? 0);
        if (!size || size > 30_000_000) return json({ error: "Choose a music file under 30 MB." }, 400);
      }
      const restarted = restartFilmAssembly(film);
      const { error } = await admin.from("character_films").update({ ...restarted, music_path: body.path, final_video_path: film.final_video_path, updated_at: new Date().toISOString() }).eq("id", film.id).eq("owner_id", owner).eq("state", "ready");
      if (error) throw error;
      kick(film.id);
      return json(await present(film.id));
    }
    if (body.action === "narration") {
      if (film.state !== "draft") return json({ error: "This film has started." }, 409);
      if (!/^[0-9a-f-]{36}\/narration-[a-zA-Z0-9-]+\.(mp3|wav|m4a)$/i.test(body.path)) return json({ error: "Upload your narration first." }, 400);
      const { data: file } = await admin.storage.from("film-media").info(body.path);
      if (!file) return json({ error: "Upload your narration first." }, 400);
      const narration = (film.narration ?? []).filter(n => n.chapter !== body.chapter).concat({ chapter: body.chapter, path: body.path, seconds: body.seconds });
      const { error } = await admin.from("character_films").update({ narration, audio_mode: "uploaded", updated_at: new Date().toISOString() }).eq("id", film.id).eq("owner_id", owner);
      if (error) throw error;
      return json(await present(film.id));
    }
    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not check the film.";
    return json({ error: message.includes("Permission") || message.includes("row-level") ? "Could not check the film." : message.slice(0, 300) }, 500);
  }
});
