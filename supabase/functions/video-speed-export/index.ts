import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { ownedVideoPath, signSpeedJob, sourceSubtitles, speedCopyPath, speedExportRoute, verifySpeedJob, videoExportSpeeds } from "../_shared/videoExportSpeed.ts";
import { STITCH_ENDPOINT } from "../_shared/stitchContract.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(supabaseUrl, secret);
const bucket = admin.storage.from("film-media");
const request = z.object({
  kind: z.enum(["explainer", "character", "director"]),
  id: z.string().uuid(),
  rate: z.number().refine(value => videoExportSpeeds.some(rate => Number(rate) === value) && value !== 1),
  receipt: z.string().max(270).optional(),
});

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { ...corsHeaders, "Cache-Control": "no-store" } });

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Use POST to export a video." }, 405);
  try {
    const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    const user = token && (await admin.auth.getUser(token)).data.user;
    if (!user) return json({ error: "Sign in to export a video." }, 401);
    const parsed = request.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Choose a valid export speed and finished video." }, 400);
    const source = parsed.data;
    let path: unknown;
    let publicUrl: string | undefined;
    let captions = false;
    if (source.kind === "explainer") {
      const { data, error } = await admin.from("explainer_exports").select("output_path,caption_config")
        .eq("owner_id", user.id).eq("id", source.id).eq("state", "done").maybeSingle();
      if (error) throw error;
      path = data?.output_path;
      captions = data?.caption_config?.enabled === true;
    } else if (source.kind === "character") {
      const { data, error } = await admin.from("character_films").select("final_video_path")
        .eq("owner_id", user.id).eq("id", source.id).maybeSingle();
      if (error) throw error;
      path = data?.final_video_path;
    } else {
      const { data, error } = await admin.from("story_projects").select("state")
        .eq("owner_id", user.id).eq("id", source.id).eq("category", "director").maybeSingle();
      if (error) throw error;
      const saved = data?.state?.studioSequence?.videoUrl;
      if (typeof saved === "string" && saved.startsWith("https://")) publicUrl = saved;
    }

    const privatePath = ownedVideoPath(path, user.id, source) ? path : null;
    const revision = privatePath ?? publicUrl;
    if (!revision) return json({ error: "This finished video could not be found." }, 404);
    const outputPath = await speedCopyPath(user.id, source, revision, source.rate);
    const subtitlesPath = outputPath.replace(/\.mp4$/, ".srt");
    const [{ data: saved }, { data: subtitles }] = await Promise.all([
      bucket.createSignedUrl(outputPath, 900, { download: `video-${source.rate}x.mp4` }),
      captions ? bucket.createSignedUrl(subtitlesPath, 900, { download: `subtitles-${source.rate}x.srt` }) : Promise.resolve({ data: null }),
    ]);
    if (saved) return json({ video: saved.signedUrl, subtitles: subtitles?.signedUrl });

    const key = Deno.env.get("RUNPOD_API_KEY");
    if (!key) return json({ error: "Speed export is temporarily unavailable." }, 503);
    const base = `https://api.runpod.ai/v2/${STITCH_ENDPOINT}`;
    const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

    if (source.receipt) {
      const job = await verifySpeedJob(secret, user.id, outputPath, source.receipt);
      if (!job) return json({ error: "The video changed or this export expired. Start a new copy." }, 409);
      const response = await fetch(`${base}/status/${encodeURIComponent(job)}`, { headers, signal: AbortSignal.timeout(10_000) });
      if (!response.ok) {
        return response.status === 404
          ? json({ error: "This export expired. Start a new copy." }, 409)
          : json({ error: "Could not check export progress." }, 503);
      }
      const status = await response.json();
      if (status.status === "COMPLETED" || ["FAILED", "CANCELLED", "TIMED_OUT"].includes(status.status)) {
        // The worker can complete between the first storage check and the status call.
        if (status.status === "COMPLETED" && status.output?.saved) {
          const { data } = await bucket.createSignedUrl(outputPath, 900, { download: `video-${source.rate}x.mp4` });
          const { data: srt } = captions ? await bucket.createSignedUrl(subtitlesPath, 900, { download: `subtitles-${source.rate}x.srt` }) : { data: null };
          if (data) return json({ video: data.signedUrl, subtitles: srt?.signedUrl });
          return json({ error: "The export is saved but its download is temporarily unavailable." }, 503);
        }
        return json({ error: status.output?.error || "The speed export failed. You can try again." }, 422);
      }
      return json({ pending: true });
    }

    const [{ data: video }, { data: output }, { data: srt }] = await Promise.all([
      privatePath ? bucket.createSignedUrl(privatePath, 7200) : Promise.resolve({ data: { signedUrl: publicUrl } }),
      bucket.createSignedUploadUrl(outputPath, { upsert: true }),
      captions && privatePath ? bucket.createSignedUrl(sourceSubtitles(privatePath), 7200) : Promise.resolve({ data: null }),
    ]);
    const { data: subtitleOutput } = srt ? await bucket.createSignedUploadUrl(subtitlesPath, { upsert: true }) : { data: null };
    if (!video?.signedUrl || !output?.signedUrl || (srt && !subtitleOutput)) return json({ error: "Could not prepare the video files." }, 503);
    const response = await fetch(`${base}/run`, {
      method: "POST", headers, signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ input: { route: speedExportRoute, params: {
        source_url: video.signedUrl, public_source: !!publicUrl, output_url: output.signedUrl, rate: source.rate,
        ...(srt && subtitleOutput ? { subtitle_url: srt.signedUrl, subtitle_output_url: subtitleOutput.signedUrl } : {}),
      } } }),
    });
    const result = await response.json();
    if (!response.ok || typeof result.id !== "string") return json({ error: "Could not start the speed export." }, 502);
    return json({ receipt: await signSpeedJob(secret, user.id, outputPath, result.id) });
  } catch {
    return json({ error: "The speed export service is temporarily unavailable." }, 503);
  }
});
