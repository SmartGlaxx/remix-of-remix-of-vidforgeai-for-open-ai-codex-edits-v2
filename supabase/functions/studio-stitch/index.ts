import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { renderWatermark } from "../_shared/exportBranding.ts";
import { resolveAccountTier } from "../_shared/accountAccess.ts";
import { exportResolution } from "../_shared/watermark.ts";
import { z } from "npm:zod@3";
import { STITCH_ENDPOINT, stitchEnvelope } from "./contract.ts";
import { MAX_PLANNED_CLIPS } from "../_shared/visualDirector.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const httpsUrl = z.string().url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
}, "Public HTTPS URL required");
const Request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("submit"),
    video_clips: z.array(z.object({ url: httpsUrl, shot_index: z.number().int().nonnegative(), words: z.number().int().positive().optional() })).min(1).max(MAX_PLANNED_CLIPS),
    preserve_clip_audio: z.boolean().optional(),
    narrated_cuts: z.literal(true).optional(),
    soundtrack_url: httpsUrl.optional(),
    voiceover_url: httpsUrl.optional(),
    resolution: z.enum(["1280x720", "720x1280", "1920x1080", "1080x1920", "3840x2160", "2160x3840"]).optional(),
    watermark: z.object({
      enabled: z.boolean().optional(), type: z.enum(["default_badge", "custom_text", "custom_logo"]).optional(),
      text: z.string().max(100).optional(), logo_path: z.string().max(100).optional(),
      position: z.string().max(30).optional(), opacity: z.number().optional(), scale: z.number().optional(),
    }).optional(),
  }),
  z.object({ action: z.literal("status"), job_id: z.string().min(1).max(200) }),
]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer /i, "");
    if (!token) return json({ error: "Sign in to export a video." }, 401);
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return json({ error: "Sign in to export a video." }, 401);
    const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    });
    const tier = await resolveAccountTier(caller, user);
    const key = Deno.env.get("RUNPOD_API_KEY");
    if (!key) return json({ error: "Stitch service not configured" }, 500);
    const parsed = Request.safeParse(await req.json());
    if (!parsed.success) return json({ error: "Invalid stitch request", details: parsed.error.flatten() }, 400);
    const input = parsed.data;
    if (input.action === "submit" && input.video_clips.length < 2 &&
      !(input.narrated_cuts && input.voiceover_url && input.preserve_clip_audio === false))
      return json({error:"Stitching requires two clips or one narrated clip."},400);
    const base = `https://api.runpod.ai/v2/${STITCH_ENDPOINT}`;
    const status = input.action === "status";
    const response = await fetch(input.action === "status" ? `${base}/status/${encodeURIComponent(input.job_id)}` : `${base}/run`, {
      method: status ? "GET" : "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      ...(input.action === "submit" ? { body: JSON.stringify(stitchEnvelope({
        video_clips: input.video_clips, soundtrack_url: input.soundtrack_url, voiceover_url: input.voiceover_url,
        ...(input.preserve_clip_audio !== undefined ? {preserve_clip_audio:input.preserve_clip_audio} : {}),
        ...(input.narrated_cuts && input.voiceover_url && input.preserve_clip_audio === false ? {narrated_cuts:true} : {}),
        resolution: exportResolution(tier, input.resolution),
        watermark: await renderWatermark(admin.storage, user.id, tier, input.watermark),
      })) } : {}),
    });
    const data = await response.json();
    if (!response.ok || status) return json(data, response.status);
    return json({ job_id: data.id, status: data.status ?? "IN_QUEUE" });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Stitch request failed" }, 500);
  }
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}