// Owner-authorized edits. The browser cannot write worker-owned export columns.
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { countSpokenWords } from "../_shared/narrationPerformance.ts";
import { narrationEmotions, normalizeNarrationEmotion } from "../_shared/narrationEmotion.ts";

import { isPictureUpload, pictureMaxBytes, pictureNumbers, pictureProblem, pictureReferenceLimit, scenePicture, supportsPictureReferences } from "../_shared/explainerPictures.mjs";
import { pictureDownloadUrl } from "../_shared/explainerPictureStorage.ts";

const baseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const admin = createClient(baseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const uuid = z.string().uuid();
const pictureFields = ["image", "image_url", "image_path", "endImage"] as const;
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("retake"), export_id: uuid, request_id: uuid, index: z.number().int().min(0).max(179), prompt: z.string().trim().min(4).max(600), emotion: z.enum(narrationEmotions).optional(), line: z.string().trim().min(1).max(1000).optional(), reference_path: z.string().max(180).optional() }),
  z.object({ action: z.literal("download_picture"), export_id: uuid, index: z.number().int().min(0).max(399), candidate: z.boolean().optional() }),
  z.object({ action: z.literal("accept"), export_id: uuid, request_id: uuid }),
  z.object({ action: z.literal("discard"), export_id: uuid }),
  z.object({ action: z.literal("restore_previous"), export_id: uuid, request_id: uuid, index: z.number().int().min(0).max(179), path: z.string() }),
  z.object({ action: z.literal("discard_previous"), export_id: uuid, index: z.number().int().min(0).max(179), path: z.string() }),
  z.object({ action: z.literal("music"), export_id: uuid, request_id: uuid, path: z.string().nullable() }),
]);

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  const bearer = request.headers.get("authorization")?.replace(/^Bearer /i, "");
  if (!bearer) return json({ error: "Sign in to edit a video." }, 401);
  const { data: { user }, error: authError } = await admin.auth.getUser(bearer);
  if (authError || !user) return json({ error: "Sign in to edit a video." }, 401);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid edit request." }, 400);
  const b = parsed.data;
  const { data: job, error } = await admin.from("explainer_exports")
    .select("id,owner_id,state,scenes,output_path,edit_request,music_path,voice,format")
    .eq("id", b.export_id).eq("owner_id", user.id).maybeSingle();
  if (error) return json({ error: error.message }, 500);
  if (!job || !job.output_path) return json({ error: "Finished video not found." }, 404);
  const current = job.edit_request as Record<string, unknown> | null;
  if (current && "request_id" in b && current.request_id === b.request_id) return json({ ok: true, edit_request: current });

  if (b.action === "download_picture") {
    const scene = job.scenes?.[b.index];
    const source = b.candidate
      ? current?.kind === "retake" && current.stage === "ready" && current.index === b.index ? current : undefined
      : scene;
    const picture = scenePicture(source, user.id, job.id, baseUrl);
    if (!picture) return json({ error: "This scene has no saved picture to download." }, 404);
    try {
      const download_url = await pictureDownloadUrl(admin.storage, picture, user.id, job.id,
        `scene-${b.index + 1}${b.candidate ? "-replacement" : ""}`);
      return json({ download_url });
    } catch {
      return json({ error: "The saved picture could not be downloaded." }, 502);
    }
  }

  if (b.action === "discard") {
    if (!current || current.kind !== "retake" || job.state === "running") return json({ error: "No finished replacement to discard." }, 409);
    const candidate = current.candidate_path;
    const { data: updated, error: updateError } = await admin.from("explainer_exports")
      .update({ edit_request: null, state: "done", progress: "Ready", error: null, operation: null })
      .eq("id", job.id).eq("owner_id", user.id).eq("state", job.state).eq("edit_request->>request_id",current.request_id).select("id").maybeSingle();
    if (updateError) return json({ error: updateError.message }, 500);
    if (!updated) return json({error:"Replacement changed. Refresh and retry."},409);
    if (typeof candidate === "string") await admin.storage.from("film-media").remove([candidate]);
    return json({ ok: true });
  }
  const passageFields = ["passage_audio", "audio_start", "audio_end", "passage_timing"] as const;
  if (b.action === "accept") {
    if (job.state !== "done" || current?.kind !== "retake" || current.stage !== "ready" || typeof current.candidate_path !== "string" || !Array.isArray(job.scenes)) return json({ error: "The replacement is not ready." }, 409);
    const index = Number(current.index);
    if (!Number.isInteger(index) || index < 0 || index >= job.scenes.length) return json({ error: "Scene not found." }, 409);
    const scenes = structuredClone(job.scenes) as Record<string, unknown>[];
    const scene = scenes[index];
    const previous = typeof scene.clip_path === "string" ? scene.clip_path : `${user.id}/${job.id}/scene-${index}.mp4`;
    scene.previous_clips = [...(Array.isArray(scene.previous_clips) ? scene.previous_clips : []), previous];
    scene.clip_path = current.candidate_path;
    const emotionRetake = typeof current.emotion === "string" && typeof current.audio === "string";
    if (emotionRetake || scene.narration_takes || current.data_timing || current.board_timing) {
      const direction = scene.direction as Record<string, unknown> | undefined;
      const narration = (scene.narration_takes ?? {}) as Record<string, Record<string, unknown>>;
      const original = {
        line: scene.line ?? null, narration_seconds: scene.narration_seconds ?? null,
        emotion: direction?.emotion ?? null, audio: scene.audio ?? null, voiceParts: scene.voiceParts ?? null,
        wordTimings: scene.wordTimings ?? null, srt: scene.srt ?? null, data_timing: scene.data_timing ?? null,
        board_timing: scene.board_timing ?? null, timelineSeconds: scene.timelineSeconds ?? null,
        ...Object.fromEntries(passageFields.map(field => [field, scene[field] ?? null])),
      };
      for (const path of scene.previous_clips as string[]) {
        narration[path] ??= original;
        // All takes made before text editing shared the same line.
        narration[path].line ??= scene.line;
        if (current.board_timing && !("timelineSeconds" in narration[path])) {
          narration[path].timelineSeconds = scene.timelineSeconds ?? null;
        }
      }
      const boardTiming = current.board_timing as { duration: number; narrationSeconds: number } | undefined;
      const boardVersion = boardTiming
        ? { board_timing: boardTiming, timelineSeconds: boardTiming.duration, narration_seconds: boardTiming.narrationSeconds }
        : {};
      narration[current.candidate_path] = emotionRetake
        ? { line: current.line ?? scene.line, narration_seconds: current.narration_seconds ?? null, emotion: current.emotion, audio: current.audio, voiceParts: null, wordTimings: current.wordTimings ?? null, srt: current.srt ?? null, data_timing: current.data_timing ?? null, ...boardVersion }
        : { ...original, data_timing: current.data_timing ?? original.data_timing, ...boardVersion };
      scene.narration_takes = narration;
      if (emotionRetake) {
        scene.direction = { ...direction, emotion: current.emotion };
        scene.audio = current.audio;
        if (typeof current.line === "string") scene.line = current.line;
        if (typeof current.narration_seconds === "number") scene.narration_seconds = current.narration_seconds;
        else delete scene.narration_seconds;
        delete scene.voiceParts;
        for (const field of passageFields) delete scene[field];
        if (Array.isArray(current.wordTimings)) scene.wordTimings = current.wordTimings; else delete scene.wordTimings;
        if (typeof current.srt === "string") scene.srt = current.srt; else delete scene.srt;
      }
      Object.assign(scene, boardVersion);
    }
    if (typeof current.image === "string" || scene.picture_takes) {
      const pictures = (scene.picture_takes ?? {}) as Record<string, Record<string, unknown>>;
      const original = Object.fromEntries(pictureFields.map(field => [field, scene[field] ?? null]));
      pictures[previous] ??= original;
      if (typeof current.image === "string") {
        scene.image = current.image;
        delete scene.image_url;
        delete scene.image_path;
        if (typeof current.endImage === "string") scene.endImage = current.endImage;
        else delete scene.endImage;
      }
      pictures[current.candidate_path] = Object.fromEntries(pictureFields.map(field => [field, scene[field] ?? null]));
      scene.picture_takes = pictures;
    }
    if (current.data_timing) scene.data_timing = current.data_timing;
    const { data: updated, error: updateError } = await admin.from("explainer_exports")
      .update({ scenes, edit_request: { kind: "assemble", request_id: b.request_id }, state: "queued", progress: "Inserting approved scene", error: null, lease: null, lease_until: null })
      .eq("id", job.id).eq("owner_id", user.id).eq("state", "done").eq("edit_request->>request_id",current.request_id).select("id").maybeSingle();
    return updateError ? json({ error: updateError.message }, 500) : updated ? json({ ok: true }) : json({ error: "Export changed while editing. Refresh and retry." }, 409);
  }
  if (b.action === "restore_previous" || b.action === "discard_previous") {
    if(job.state !== "done" || current || !Array.isArray(job.scenes) || b.index >= job.scenes.length) return json({error:"Wait for the current edit to finish."},409);
    const scenes = structuredClone(job.scenes) as Record<string, unknown>[];
    const scene = scenes[b.index];
    const previous = Array.isArray(scene.previous_clips) ? scene.previous_clips as string[] : [];
    const prefix=`${user.id}/${job.id}/`;
    if (!previous.includes(b.path) || !b.path.startsWith(prefix) || !new RegExp(`^scene-${b.index}(-(take-[0-9a-f-]{36}|recovered))?\\.mp4$`).test(b.path.slice(prefix.length))) return json({error:"Previous clip not found."},404);
    const retained = previous.filter(path=>path!==b.path);
    scene.previous_clips=retained;
    if(b.action==="restore_previous"){
      if(typeof scene.clip_path==="string")retained.push(scene.clip_path);
      scene.clip_path=b.path;
      const pictures = scene.picture_takes as Record<string, Record<string, unknown>> | undefined;
      const picture = pictures?.[b.path];
      if (picture) for (const field of pictureFields) {
        if (picture[field] == null) delete scene[field]; else scene[field] = picture[field];
      }
      const direction = scene.direction as Record<string, unknown> | undefined;
      const saved = (scene.narration_takes as Record<string, { line?: string; narration_seconds?: number; emotion?: string; audio?: string; voiceParts?: unknown[]; wordTimings?: unknown[]; srt?: string; data_timing?: unknown; board_timing?: unknown; timelineSeconds?: number } & Partial<Record<typeof passageFields[number], unknown>>> | undefined)?.[b.path];
      if (saved) {
        if (typeof saved.line === "string") scene.line = saved.line;
        if ("narration_seconds" in saved) {
          if (typeof saved.narration_seconds === "number") scene.narration_seconds = saved.narration_seconds;
          else delete scene.narration_seconds;
        }
        scene.direction = { ...direction, emotion: saved.emotion ?? "neutral" };
        if (saved.audio) scene.audio = saved.audio; else delete scene.audio;
        if (saved.voiceParts) scene.voiceParts = saved.voiceParts; else delete scene.voiceParts;
        if (saved.wordTimings) scene.wordTimings = saved.wordTimings; else delete scene.wordTimings;
        if (saved.srt) scene.srt = saved.srt; else delete scene.srt;
        if (saved.data_timing) scene.data_timing = saved.data_timing; else delete scene.data_timing;
        if (saved.board_timing) scene.board_timing = saved.board_timing; else delete scene.board_timing;
        for (const field of passageFields) {
          if (saved[field] == null) delete scene[field]; else scene[field] = saved[field];
        }
        if ("timelineSeconds" in saved) {
          if (typeof saved.timelineSeconds === "number") scene.timelineSeconds = saved.timelineSeconds;
          else delete scene.timelineSeconds;
        }
      }
    } else {
      if (scene.narration_takes) delete (scene.narration_takes as Record<string, unknown>)[b.path];
      if (scene.picture_takes) delete (scene.picture_takes as Record<string, unknown>)[b.path];
    }
    const {data:updated,error:updateError}=await admin.from("explainer_exports")
      .update({scenes,...(b.action==="restore_previous"?{edit_request:{kind:"assemble",request_id:b.request_id},state:"queued",progress:"Restoring previous scene",lease:null,lease_until:null}:{})})
      .eq("id",job.id).eq("owner_id",user.id).eq("state","done").is("edit_request",null).select("id").maybeSingle();
    if(updateError || !updated)return json({error:updateError?.message??"Export changed while editing."},409);
    if(b.action==="discard_previous")await admin.storage.from("film-media").remove([b.path]);
    return json({ok:true});
  }
  if (job.state !== "done" || current) return json({ error: "Wait for the current edit to finish or discard its candidate." }, 409);

  let patch: Record<string, unknown>;
  if (b.action === "retake") {
    if (!Array.isArray(job.scenes) || b.index >= job.scenes.length) return json({ error: "Scene not found." }, 404);
    const scene = job.scenes[b.index];
    const emotion = b.emotion ?? (b.line !== undefined ? normalizeNarrationEmotion(scene?.direction?.emotion) : undefined);
    if (emotion) {
      if (!scene?.line?.trim() || scene.direction?.sound === "silence") {
        return json({ error: "Choose a narrated scene." }, 400);
      }
      if (b.line !== undefined && !countSpokenWords(b.line)) return json({ error: "Enter words for the narrator to speak." }, 400);
    }
    const pictures = emotion ? [] : pictureNumbers(b.prompt);
    if (b.reference_path !== undefined && (emotion || !isPictureUpload(b.reference_path, user.id, job.id))) {
      return json({ error: "Use a picture reference uploaded for this video." }, 400);
    }
    if (pictures.length + Number(!!b.reference_path) > pictureReferenceLimit) {
      return json({ error: `Choose up to ${pictureReferenceLimit} picture references per replacement.` }, 400);
    }
    if ((pictures.length || b.reference_path) && !supportsPictureReferences(scene, job.format)) {
      return json({ error: "This scene uses generated graphics without a replaceable image." }, 400);
    }
    for (const number of pictures) {
      const problem = pictureProblem(number, job.scenes.length, !!scenePicture(job.scenes[number - 1], user.id, job.id, baseUrl));
      if (problem) return json({ error: problem }, 400);
    }
    if (b.reference_path) {
      const { data: file, error: fileError } = await admin.storage.from("film-media").info(b.reference_path);
      if (fileError || !file?.size || file.size > pictureMaxBytes) return json({ error: "The reference image is missing or exceeds 10 MB." }, 400);
    }
    // Keep the approved picture and line paired with the active clip until the candidate is accepted.
    patch = { edit_request: { kind: "retake", stage: "queued", index: b.index, prompt: b.prompt, emotion, line: b.line, request_id: b.request_id,
      ...(b.reference_path ? { reference_path: b.reference_path } : {}), ...(pictures.length ? { picture_indices: pictures } : {}) },
      progress: `Preparing replacement for scene ${b.index + 1}` };
  } else if (b.action === "music") {
    if (b.path !== null) {
      const prefix = `${user.id}/${job.id}/`;
      if (!b.path.startsWith(prefix) || !/^music-[0-9a-f-]{36}\.(mp3|wav|m4a)$/i.test(b.path.slice(prefix.length))) return json({ error: "Select music uploaded for this video." }, 400);
      const name = b.path.slice(prefix.length);
      const { data: files, error: fileError } = await admin.storage.from("film-media").list(prefix.slice(0, -1), { search: name, limit: 10 });
      if (fileError || !files?.some(file => file.name === name && Number(file.metadata?.size ?? 0) <= 30_000_000)) return json({ error: "Music file not found or exceeds 30 MB." }, 400);
    }
    patch = { music_path: b.path, edit_request: { kind: "assemble", request_id: b.request_id }, progress: "Updating background music" };
  } else return json({ error: "Invalid edit." }, 400);
  const { data: updated, error: updateError } = await admin.from("explainer_exports")
    .update({ ...patch, state: "queued", error: null, lease: null, lease_until: null })
    .eq("id", job.id).eq("owner_id", user.id).eq("state", "done").is("edit_request", null).select("id").maybeSingle();
  return updateError ? json({ error: updateError.message }, 500) : updated ? json({ ok: true }) : json({ error: "Export changed while editing. Refresh and retry." }, 409);
});
