import { transcriptWords } from "./hookTranscript.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { STITCH_ENDPOINT } from "../_shared/stitchContract.ts";
import { canDownloadJoinedFilm, joinedFilmUrl } from "../_shared/joinedHookMedia.ts";
import type { HookReport } from "../_shared/hookIntelligence.ts";
import { gradeHookStills, type hookPointSchema } from "./hookVision.ts";
import type { z } from "npm:zod@3";

type Point = z.infer<typeof hookPointSchema>;
type JoinedAction = {id:string; token:string} & (
  {action:"joined_hook_poll"} |
  {action:"joined_hook_upload";path:string} |
  {action:"joined_hook_transcript";path:string} |
  {action:"joined_hook_review";points:Point[];batch?:number} |
  {action:"joined_hook_report";report:HookReport}
);
type Reply = [Record<string,unknown>, number?];

export async function joinedHookRequest(db:SupabaseClient, b:JoinedAction, env = (key:string)=>Deno.env.get(key), send = fetch): Promise<Reply> {
  const {data:job,error} = await db.from("joined_film_hook_checks")
    .select("id,owner_id,stitch_id,film_url,created_at,review_started,review_batch,transcript_started,media_path,clip_seconds,clip_chapters,hook").eq("id",b.id).eq("lease",b.token).eq("state","pending").maybeSingle();
  if (error) return [{error:"Could not load the joined hook check."},503];
  if (!job) return [{error:"Lost joined hook check lease."},409];
  const prefix = `${job.owner_id}/${b.id}/`;
  const ownsStill = (path:string) => path.startsWith(prefix) && /^hook-(?:[0-9]|[12][0-9])-[0-5]\.jpg$/.test(path.slice(prefix.length));
  const audioPath = `${prefix}hook-audio.mp3`;
  const sourceDetails = {
    ...(Array.isArray(job.clip_seconds) ? {clipSeconds:job.clip_seconds,canTranscribe:!job.transcript_started} : {}),
    ...(Array.isArray(job.clip_chapters) ? {clipChapters:job.clip_chapters} : {}),
  };
  const save = async (patch:Record<string,unknown>, match?:[string,number|boolean]): Promise<Reply> => {
    const update = db.from("joined_film_hook_checks").update(patch).eq("id",b.id).eq("lease",b.token).eq("state","pending");
    const {data,error} = await (match ? update.eq(...match) : update).select("id").maybeSingle();
    return error ? [{error:"Could not persist the joined hook check."},503] : data ? [{ok:true}] : [{error:"Lost joined hook check lease."},409];
  };
  const unavailable = (summary:string, filmUrl = job.film_url) => save({
    state:"unavailable",film_url:filmUrl,lease:null,lease_until:null,
    report:{status:"unavailable",openingScore:job.hook.selected.score,points:[],summary},
  });

  if (b.action === "joined_hook_poll") {
    if (job.review_started) return unavailable("The hook check was interrupted. Your video is ready.");
    if (typeof job.media_path === "string" && job.media_path.startsWith(`${job.owner_id}/film-`)) {
      const {data,error} = await db.storage.from("film-media").createSignedUrl(job.media_path,300);
      return error || !data?.signedUrl ? unavailable("The finished film could not be read for its hook check.")
        : [{url:data.signedUrl,...sourceDetails}];
    }
    if (job.film_url) return [{url:job.film_url,...sourceDetails}];
    if (Date.now() - Date.parse(job.created_at) > 6 * 60 * 60 * 1000) return save({state:"failed",lease:null,lease_until:null});
    const defer = () => save({next_poll_at:new Date(Date.now()+15000).toISOString(),lease:null,lease_until:null});
    try {
      const key = env("RUNPOD_API_KEY");
      if (!key) return defer();
      const response = await send(`https://api.runpod.ai/v2/${STITCH_ENDPOINT}/status/${encodeURIComponent(job.stitch_id)}`, {
        headers:{Authorization:`Bearer ${key}`},signal:AbortSignal.timeout(12000),
      });
      if (!response.ok) return defer();
      const status = await response.json();
      if (["FAILED","CANCELLED","TIMED_OUT"].includes(status.status)) return save({state:"failed",lease:null,lease_until:null});
      if (status.status !== "COMPLETED") return defer();
      const url = joinedFilmUrl(status.output);
      if (!url) return save({state:"failed",lease:null,lease_until:null});
      if (!canDownloadJoinedFilm(url,env("STORAGE_PUBLIC_HOST"))) {
        return unavailable("This film host is unavailable for the hook check. Your video is ready.",url);
      }
      const saved = await save({film_url:url});
      return saved[1] ? saved : [{url,...sourceDetails}];
    } catch {
      return defer();
    }
  }

  if (!job.film_url && !job.media_path) return [{error:"The finished film is unavailable."},409];
  const bucket = db.storage.from("film-media");
  if (b.action === "joined_hook_upload") {
    if (b.path !== audioPath && !ownsStill(b.path)) return [{error:"Hook still outside this export."},403];
    const { data,error } = await bucket.createSignedUploadUrl(b.path,{upsert:true});
    return error || !data ? [{error:"Could not upload a hook still."},503] : [{url:data.signedUrl}];
  }

  if (b.action === "joined_hook_transcript") {
    if (b.path !== audioPath) return [{error:"Hook audio outside this export."},403];
    const key = env("OPENAI_API_KEY");
    if (!key) return [{error:"Hook transcription is unavailable."},503];
    const reserved = await save({transcript_started:true},["transcript_started",false]);
    if (reserved[1]) return reserved;
    try {
      const {data,error} = await bucket.createSignedUrl(audioPath,180);
      if (error || !data?.signedUrl) return [{error:"Hook audio is missing."},503];
      return [{words:await transcriptWords(data.signedUrl,key,send)}];
    } catch {
      return [{error:"The hook transcription did not finish."},502];
    } finally {
      await bucket.remove([audioPath]).catch(()=>{});
    }
  }

  const points = b.action === "joined_hook_review" ? b.points : b.report.points;
  if (points.some(point=>point.stillPaths.some(still=>!ownsStill(still)))) return [{error:"Hook still outside this export."},403];
  if (b.action === "joined_hook_report") return save({
    state:b.report.status === "unavailable" ? "unavailable" : "done",
    report:{...b.report,outputPath:job.media_path ?? job.film_url},lease:null,lease_until:null,
  });

  const key = env("OPENAI_API_KEY");
  if (!key) return [{error:"The hook video critic is unavailable."},503];
  // Persist intent before the paid call. An expired lease after this write
  // yields an unavailable report rather than charging for a second review.
  const batch = b.batch ?? 0;
  const started = await save({review_started:true,review_batch:batch+1,lease_until:new Date(Date.now()+600000).toISOString()},["review_batch",batch]);
  if (started[1]) return started;
  try {
    const reviews = await gradeHookStills(b.points,async still=>{
      const {data,error} = await bucket.createSignedUrl(still,120);
      if (error || !data?.signedUrl) throw new Error("Missing hook still.");
      return data.signedUrl;
    },key,send);
    return [{reviews}];
  } catch {
    return [{error:"The hook video critic did not finish."},502];
  }
}
