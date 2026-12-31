import { joinedHookRequest } from "./joinedHook.ts";
import { gradeHookStills, hookPointSchema } from "./hookVision.ts";
// Authenticated bridge for the external explainer worker. The worker holds only
// EXPLAINER_WORKER_TOKEN; the service-role key never leaves Lovable Cloud.
import { createClient } from "npm:@supabase/supabase-js@2";
import { renderWatermark } from "../_shared/exportBranding.ts";
import { resolveAccountTier } from "../_shared/accountAccess.ts";
import { exportResolution } from "../_shared/watermark.ts";
import { z } from "npm:zod@3";
import { MAX_PLANNED_CLIPS } from "../_shared/visualDirector.ts";

const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey, { auth: { persistSession: false } });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const id = z.string().uuid();
const path = z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/((scene-\d{1,4}(-(take-[0-9a-f-]{36}|recovered))?|final(-[0-9a-f-]{36})?)\.mp4|subtitles\.srt|music-[0-9a-f-]{36}\.(mp3|wav|m4a)|hook-\d{1,2}-[0-5]\.jpg)$/);
const whiteboardClipPath = z.string().regex(/^[0-9a-f-]{36}\/whiteboard-motion\/[0-9a-f-]{36}\.mp4$/);
const joinedHookPointSchema = hookPointSchema.extend({scene:z.number().int().nonnegative().max(MAX_PLANNED_CLIPS-1)});
const hookReportSchema = (pointSchema: typeof hookPointSchema) => z.object({
  status:z.enum(["passed","weak","unavailable"]),openingScore:z.number().min(0).max(100),summary:z.string().max(400),
  points:z.array(pointSchema.extend({status:z.enum(["passed","weak"]),score:z.number().min(0).max(100),
    reasons:z.array(z.string().max(260)).max(20),ratings:z.record(z.any()).optional()})).max(30),
});
const Body = z.discriminatedUnion("action", [
  z.object({ action:z.literal("presenter"),id,token:id,index:z.number().int().min(0).max(179),request_id:id,job_id:id.optional() }),
  z.object({ action:z.literal("hook_review"),id,token:id,output_path:path,points:z.array(hookPointSchema).min(1).max(4) }),
  z.object({ action:z.literal("hook_report"),id,token:id,output_path:path,report:hookReportSchema(hookPointSchema) }),
  z.object({ action:z.literal("claim_joined_hook"),token:id }),
  z.object({ action:z.literal("joined_hook_poll"),id,token:id }),
  z.object({ action:z.literal("joined_hook_upload"),id,token:id,path:z.string().max(180) }),
  z.object({ action:z.literal("joined_hook_transcript"),id,token:id,path:z.string().max(180) }),
  z.object({ action:z.literal("joined_hook_review"),id,token:id,points:z.array(joinedHookPointSchema).min(1).max(4),batch:z.number().int().min(0).max(7).optional() }),
  z.object({ action:z.literal("joined_hook_report"),id,token:id,report:hookReportSchema(joinedHookPointSchema) }),
  z.object({ action:z.literal("branding"),id,token:id }),
  z.object({action:z.literal("cleanup"),id,token:id}),
  z.object({ action: z.literal("claim"), token: id }),
  z.object({ action: z.literal("save"), id, token: id, patch: z.object({
    music_brief:z.string().max(1200).optional(), music_url:z.string().url().optional(), music_job_id:z.string().optional(), music_attempted:z.boolean().optional(), music_note:z.string().max(450).optional(),
    assembly_retries:z.number().int().min(1).max(2).optional(),
    story_draft: z.record(z.any()).optional(),
    whiteboard_export_timing: z.object({
      selected_duration_seconds:z.number().positive(), narration_seconds:z.number().nonnegative().nullable(),
      final_duration_seconds:z.number().positive(), scenes:z.array(z.object({
        scene_index:z.number().int().min(0).max(399), narration_ms:z.number().int().nonnegative().nullable(),
        reveal_ms:z.number().int().nonnegative().nullable(), scene_ms:z.number().int().positive(),
        line_count:z.number().int().min(0).max(4).nullable(), compressed_reveal:z.boolean().optional(), alignment_fallback:z.boolean().optional(),
      })).max(400),
    }).optional(),
    scenes: z.array(z.any()).max(400).optional(), progress: z.string().max(200).optional(),
    operation: z.string().max(200).nullable().optional(), state: z.enum(["running", "done", "attention"]).optional(),
    error: z.string().max(500).optional(), output_path: path.optional(), thumbnail_path: path.nullable().optional(),
    edit_request: z.record(z.any()).nullable().optional(),
    output_history: z.array(path).max(100).optional(),
  }).strict() }),
  // One finished picture, narration track or clip, merged into its own scene only.
  z.object({ action: z.literal("save_scene"), id, token: id, index: z.number().int().min(0).max(399),
    patch: z.record(z.any()), progress: z.string().max(200).optional(), operation: z.string().max(200).nullable().optional() }),
  z.object({ action: z.literal("invoke"), id, token: id, name: z.enum(["generate-script", "generate-visual", "generate-speech", "generate-music"]), body: z.record(z.any()) }),
  z.object({ action: z.literal("upload_url"), id, token: id, path }),
  z.object({ action: z.literal("download_url"), id, token: id, path: z.union([path, whiteboardClipPath]) }),
]);

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// A whole-list save may add or change scene details but never drops one that is
// already stored, so an older copy of the list cannot erase finished work.
function keepSavedWork(stored: unknown, incoming: unknown[]) {
  const before = Array.isArray(stored) ? stored : [];
  const merged = incoming.map((scene, i) => {
    const kept = before[i];
    if (!kept || typeof kept !== "object" || !scene || typeof scene !== "object") return scene ?? kept;
    const next: Record<string, unknown> = { ...(kept as Record<string, unknown>) };
    for (const [key, value] of Object.entries(scene as Record<string, unknown>)) if (value !== null && value !== undefined) next[key] = value;
    return next;
  });
  return [...merged, ...before.slice(merged.length)];
}

async function invokeInternal(name: string, body: Record<string, unknown>) {
  const { data, error } = await db.functions.invoke(name, {
    headers: { Authorization: `Bearer ${serviceKey}` }, body,
  });
  if (!error && !data?.error) return json(data);
  // FunctionsHttpError stores the downstream JSON response in context.
  let detail = data?.error;
  if (!detail && error?.context instanceof Response) {
    const response = await error.context.clone().json().catch(() => null);
    detail = response?.error;
  }
  const message = typeof detail === "string" ? detail : error?.message ?? "Internal service unavailable";
  // Never expose either server credential, even if a downstream error echoes it.
  let safeMessage = message;
  for (const secret of [serviceKey, Deno.env.get("EXPLAINER_WORKER_TOKEN")]) {
    if (secret) safeMessage = safeMessage.split(secret).join("[redacted]");
  }
  return json({ error: safeMessage.slice(0, 500) }, 502);
}

Deno.serve(async (req) => {
  const secret = Deno.env.get("EXPLAINER_WORKER_TOKEN");
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!secret || secret.length < 32 || !safeEqual(given, secret)) return json({ error: "Unauthorized" }, 401);
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten() }, 400);
  const b = parsed.data;

  if (b.action === "claim") {
    const { data, error } = await db.rpc("claim_explainer_export", { token: b.token });
    return error ? json({ error: error.message }, 500) : json({ job: data?.[0] ?? null });
  }
  if (b.action === "claim_joined_hook") {
    const {data,error} = await db.rpc("claim_joined_film_hook_check",{p_token:b.token});
    return error ? json({error:"Could not claim a joined hook check."},503) : json({job:data?.[0] ?? null});
  }
  if (b.action === "joined_hook_poll" || b.action === "joined_hook_upload" || b.action === "joined_hook_transcript" || b.action === "joined_hook_review" || b.action === "joined_hook_report") {
    return json(...await joinedHookRequest(db,b));
  }
  // Every other action requires the caller to hold the job's live lease.
  const { data: job } = await db.from("explainer_exports").select("id,owner_id,state,output_path,lease,lease_until,presenter_mode,presenter_reference,scenes,format,whiteboard_options").eq("id", b.id).maybeSingle();
  // A lease that ran out but was not taken over still belongs to this worker: a long
  // step must not throw away the item it just finished. A takeover changes the token.
  if (!job || job.lease !== b.token) return json({ error: "Lost export lease" }, 409);

  if (b.action === "hook_review" || b.action === "hook_report") {
    if (job.state !== "done" || job.output_path !== b.output_path) return json({error:"The finished export has changed."},409);
    const prefix = `${job.owner_id}/${job.id}/`;
    const points = b.action === "hook_review" ? b.points : b.report.points;
    if (points.some(point=>point.stillPaths.some(still=>!still.startsWith(prefix) || !/^hook-\d{1,2}-[0-5]\.jpg$/.test(still.slice(prefix.length))))) {
      return json({error:"Hook still outside this export."},403);
    }
    if (b.action === "hook_report") {
      const {data,error} = await db.from("explainer_exports").update({hook_report:{ ...b.report,outputPath:b.output_path }})
        .eq("id",b.id).eq("lease",b.token).eq("state","done").eq("output_path",b.output_path).select("id").maybeSingle();
      return error ? json({error:"Could not save the hook check."},503) : data ? json({ok:true}) : json({error:"The export changed."},409);
    }
    try {
      const key = Deno.env.get("OPENAI_API_KEY");
      if (!key) return json({error:"The hook video critic is unavailable."},503);
      const reviews = await gradeHookStills(b.points,async still=>{
        const {data,error} = await db.storage.from("film-media").createSignedUrl(still,120);
        if (error || !data?.signedUrl) throw new Error("Missing hook still.");
        return data.signedUrl;
      },key);
      return json({reviews});
    } catch {
      return json({error:"The hook video critic did not finish."},502);
    }
  }
  if (b.action === "branding") {
    const [account, settings] = await Promise.all([
      db.auth.admin.getUserById(job.owner_id),
      db.from("explainer_exports").select("watermark_config,export_resolution").eq("id",job.id).single(),
    ]);
    if (account.error || settings.error) return json({ error: "Could not verify export branding permissions." }, 503);
    // The worker is not the owner; resolve the owner's server-side role for branding.
    const tier = await resolveAccountTier(db, account.data.user);
    return json({
      watermark: await renderWatermark(db.storage, job.owner_id, tier, settings.data.watermark_config),
      resolution: exportResolution(tier, settings.data.export_resolution === "4k" ? "3840x2160" : undefined),
    });
  }

  if(b.action==="cleanup"){
    // Retakes need these clips later. Older workers may still call cleanup.
    return json({ok:true,retained:true});
  }
  if (b.action === "save") {
    if (b.patch.whiteboard_export_timing && job.format !== "whiteboard") return json({error:"Whiteboard timing is only available for Whiteboard exports."},400);
    if (b.patch.thumbnail_path && !b.patch.thumbnail_path.startsWith(`${job.owner_id}/${job.id}/`)) {
      return json({ error: "Path outside job" }, 403);
    }
    const patch = b.patch.scenes ? { ...b.patch, scenes: keepSavedWork(job.scenes, b.patch.scenes) } : b.patch;
    const { data, error } = await db.from("explainer_exports")
      .update({ ...patch, lease_until: new Date(Date.now() + 300000).toISOString() })
      .eq("id", b.id).eq("lease", b.token).select("id").maybeSingle();
    if (error) return json({ error: "Could not save progress" }, 503);
    return data ? json({ ok: true }) : json({ error: "Lost export lease" }, 409);
  }
  if (b.action === "save_scene") {
    const { data, error } = await db.rpc("save_explainer_scene", {
      p_id: b.id, p_token: b.token, p_index: b.index, p_patch: b.patch,
      p_progress: b.progress ?? null, p_operation: b.operation ?? null, p_set_operation: b.operation !== undefined,
    });
    if (error) return json({ error: "Could not save progress" }, 503);
    return data ? json({ ok: true }) : json({ error: "Lost export lease" }, 409);
  }
  if(b.action==="presenter"){
    const scene=job.scenes?.[b.index];
    if(job.presenter_mode!=="animated_presenter" || !scene || scene.presenter_request!==b.request_id || !job.presenter_reference?.startsWith(job.owner_id+"/")) return json({error:"Invalid presenter request"},400);
    const body=b.job_id?{action:"status",id:b.job_id}:{action:"submit",request_id:b.request_id,duration:10,image_path:job.presenter_reference,prompt:"The same presenter in a steady medium shot, making subtle conversational gestures. "+String(scene.line).slice(0,600)};
    return invokeInternal("character-animation",{...body,owner_id:job.owner_id});
  }
  if (b.action === "invoke") {
    return invokeInternal(b.name, b.body);
  }
  const attachedMotion = b.action === "download_url" && job.format === "whiteboard"
    && whiteboardClipPath.safeParse(b.path).success
    && b.path.startsWith(`${job.owner_id}/whiteboard-motion/`)
    && b.path === job.whiteboard_options?.motionClip?.path;
  if (!attachedMotion && !b.path.startsWith(`${job.owner_id}/${job.id}/`)) return json({ error: "Path outside job" }, 403);
  const bucket = db.storage.from("film-media");
  const r = b.action === "upload_url" ? await bucket.createSignedUploadUrl(b.path, { upsert: true }) : await bucket.createSignedUrl(b.path, 600);
  if (r.error) return json({ error: r.error.message }, 500);
  return json({ url: (r.data as { signedUrl: string }).signedUrl });
});
