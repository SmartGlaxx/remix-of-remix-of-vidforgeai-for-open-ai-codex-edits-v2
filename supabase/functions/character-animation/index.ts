import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { reserveCost } from "../_shared/filmRuntime.ts";
import { runpod } from "../_shared/characterLtx.ts";
import { CHARACTER_CLIP_SECONDS, CHARACTER_CLIP_FPS, CHARACTER_VIDEO_ENDPOINT_ENV, characterVideoInput, characterVideoResult } from "../_shared/characterVideo.ts";
import { filmLimits } from "../_shared/filmLimits.ts";
import { LTX_ENDPOINT, isRunpodJob, runpodState, ownsImage, shouldSubmit, canSave, imageError } from "./contract.ts";

const schema = z.discriminatedUnion("action", [
  z.object({action:z.literal("submit"),film_id:z.string().uuid().optional(),request_id:z.string().uuid(),duration:z.number().int().min(1).max(20).default(CHARACTER_CLIP_SECONDS),image_path:z.string().max(250),end_image_path:z.string().min(1).max(250).optional(),prompt:z.string().max(4000).refine(s=>s.trim().length>0),owner_id:z.string().uuid().optional()}),
  z.object({action:z.literal("limits"),owner_id:z.string().uuid().optional()}),
  z.object({action:z.literal("list"),owner_id:z.string().uuid().optional()}),
  z.object({action:z.literal("status"),id:z.string().uuid(),owner_id:z.string().uuid().optional()}),
]);
const url = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const admin = createClient(url, serviceKey);
const table = "character_animation_jobs";
const json = (data: unknown, status=200) => new Response(JSON.stringify(data), {status,headers:{...corsHeaders,"Content-Type":"application/json"}});
async function applyRunpod(job: any, data: any): Promise<Awaited<ReturnType<typeof patch>>> {
  const result = characterVideoResult(data);
  if (result.error) return patch(job.id,{state:"failed",error:result.error},job.prediction_id);
  const timing = Number.isFinite(data.executionTime) && data.executionTime > 0
    ? {settings:{...job.settings,execution_ms:Math.round(data.executionTime)}} : {};
  const next = await patch(job.id,{...timing,state:runpodState(data.status),output_url:result.url ?? job.output_url,error:null},job.prediction_id);
  return result.url ? save(next) : next;
}
async function patch(id: string, values: Record<string, unknown>, expectedPrediction?:string) {
  const update = admin.from(table).update({...values,updated_at:new Date().toISOString()}).eq("id",id).neq("state","ready");
  if(expectedPrediction)update.eq("prediction_id",expectedPrediction);
  const {data,error}=await update.select().maybeSingle();
  if (error) throw new Error("Could not save animation status.");
  if (data) return data;
  const {data:ready,error:readError} = await admin.from(table).select().eq("id",id).single();
  if (readError) throw new Error("Could not read animation status.");
  return ready;
}
async function save(job: any) {
  if (!canSave(job)) return job;
  const path = `${job.owner_id}/character-${job.id}.mp4`;
  try {
    // Stable object path makes parallel webhook/status saves converge on one take.
    const {data:found} = await admin.storage.from("videos").list(job.owner_id,{search:`character-${job.id}.mp4`});
    if (!found?.some(f=>f.name===`character-${job.id}.mp4`)) {
      const parsed = new URL(job.output_url);
      const runpodOut = isRunpodJob(job.prediction_id) && parsed.protocol === "https:";
      if (!runpodOut && (parsed.protocol !== "https:" || !(parsed.hostname === "replicate.delivery" || parsed.hostname.endsWith(".replicate.delivery")))) throw new Error("Unexpected output host.");
      const response = await fetch(job.output_url,{signal:AbortSignal.timeout(45000)});
      if (!response.ok) throw new Error("Could not retrieve the generated video.");
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > 100*1024*1024 || !bytes.byteLength) throw new Error("Unexpected video size.");
      const {error} = await admin.storage.from("videos").upload(path,bytes,{contentType:"video/mp4",upsert:false});
      if (error && !String(error.message).toLowerCase().includes("already exists")) throw error;
    }
    return await patch(job.id,{state:"ready",video_path:path,error:null,completed_at:new Date().toISOString()});
  } catch {
    return await patch(job.id,{state:"save_failed",error:"Generation completed, but saving failed. Retry saving this same video; no new generation charge."});
  }
}
class RejectedSubmission extends Error {}
async function submitTo(endpoint:string,input:ReturnType<typeof characterVideoInput>) {
  const response=await runpod(endpoint,"/run",{method:"POST",body:JSON.stringify({input})});
  const result=await response.json().catch(()=>null);
  if (response.status>=400 && response.status<500 && response.status!==408) {
    throw new RejectedSubmission(typeof result?.error === "string" ? result.error : "Animation submission HTTP "+response.status);
  }
  if (!result?.id) throw new Error("Animation submission HTTP "+response.status);
  return result;
}
async function refresh(job:any) {
  if(job.state==="ready"||job.state==="failed")return job;
  if(canSave(job))return save(job);
  if(!job.prediction_id){
    if (Date.now()-Date.parse(job.updated_at ?? job.created_at)>90000)
      return patch(job.id,{state:"failed",error:"Submission uncertain. Reconcile with the provider before confirming a paid retry."});
    return job;
  }
  if(!isRunpodJob(job.prediction_id))return patch(job.id,{state:"failed",error:"This previous engine has been retired. Start a new animation take."});
  // Poll existing receipts against their original endpoint, including older rows.
  const response=await runpod(job.settings?.endpoint??LTX_ENDPOINT,"/status/"+encodeURIComponent(job.prediction_id.slice(7)));
  if (!response.ok) throw new Error("Animation status HTTP "+response.status);
  return applyRunpod(job,await response.json());
}
async function view(job: any) {
  const {signed_input_url,output_url,...safe} = job;
  const {data} = await admin.storage.from("character-inputs").createSignedUrl(job.image_path,3600);
  return {...safe,image_url:data?.signedUrl,video_url:job.state === "ready" ? admin.storage.from("videos").getPublicUrl(job.video_path).data.publicUrl : null};
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok",{headers:corsHeaders});
  try {
    const bearer = req.headers.get("Authorization")?.replace(/^Bearer /i,"");
    if (!bearer) return json({error:"Sign in to animate an image."},401);
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return json({error:"Provide a valid image, prompt, and request ID."},400);
    const body = parsed.data;
    // The durable film worker calls with the service key and names its owner; a browser keeps its own session.
    let owner: string;
    if (bearer === serviceKey && serviceKey) {
      if (!body.owner_id) return json({error:"Internal animation calls must name their owner."},400);
      owner = body.owner_id;
    } else {
      const {data:{user},error:authError} = await admin.auth.getUser(bearer);
      if (authError || !user) return json({error:"Sign in to animate an image."},401);
      owner = user.id;
    }
    if (body.action === "limits") return json({parallel_clips:filmLimits(name=>Deno.env.get(name)).clips});
    if (body.action === "list") {
      const {data,error} = await admin.from(table).select().eq("owner_id",owner).order("created_at",{ascending:false}).limit(100);
      if (error) throw error;
      return json({jobs:await Promise.all((data ?? []).map(view))});
    }
    if (body.action === "status") {
      const {data:job} = await admin.from(table).select().eq("id",body.id).eq("owner_id",owner).single();
      if (!job) return json({error:"Animation not found."},404);
      return json({job:await view(await refresh(job))});
    }
    const {data:existing} = await admin.from(table).select().eq("request_id",body.request_id).maybeSingle();
    if (!shouldSubmit(existing)) {
      if (existing.owner_id !== owner) return json({error:"Animation not found."},404);
      return json({job:await view(existing)});
    }
    const paths = [...new Set([body.image_path, body.end_image_path ?? body.image_path])];
    if (paths.some(path=>!ownsImage(owner,path))) return json({error:"Choose your own uploaded illustrations."},400);
    const bucket = admin.storage.from("character-inputs");
    const files = await Promise.all(paths.map(path=>bucket.info(path)));
    for (const file of files) {
      if (file.error || !file.data) return json({error:"Upload both selected keyframes first."},400);
      const invalid = imageError(file.data.contentType ?? file.data.metadata?.mimetype ?? "",Number(file.data.size ?? file.data.metadata?.size ?? 0));
      if (invalid) return json({error:invalid},400);
    }
    const signed = await Promise.all(paths.map(path=>bucket.createSignedUrl(path,86400)));
    const startUrl = signed[0].data?.signedUrl;
    const endUrl = body.end_image_path ? signed[signed.length - 1].data?.signedUrl : undefined;
    if (!startUrl || (body.end_image_path && !endUrl)) return json({error:"Could not prepare the keyframes."},503);
    const endpoint = Deno.env.get(CHARACTER_VIDEO_ENDPOINT_ENV)?.trim();
    if (!endpoint) return json({error:"The animation engine is not configured."},503);
    const input = characterVideoInput(startUrl,body.prompt,body.request_id,body.duration,endUrl);
    const settings = {duration:input.duration_seconds,resolution:"720p",fps:CHARACTER_CLIP_FPS,audio_enabled:false,
      ...(bearer===serviceKey && body.film_id && {film_id:body.film_id}),endpoint,seed:input.seed,...(body.end_image_path && {end_image_path:body.end_image_path})};
    const {data:job,error} = await admin.from(table).insert({owner_id:owner,request_id:body.request_id,image_path:body.image_path,prompt:body.prompt,settings,signed_input_url:startUrl}).select().single();
    if (error) {
      if (error.code === "23505") {
        const {data:duplicate} = await admin.from(table).select().eq("request_id",body.request_id).eq("owner_id",owner).single();
        return duplicate ? json({job:await view(duplicate)}) : json({error:"Animation not found."},404);
      }
      throw error;
    }
    let result;
    try {
      if (settings.film_id) {
        try { await reserveCost(settings.film_id,owner,"clip"); }
        catch (error) { return json({job:await view(await patch(job.id,{state:"failed",error:String(error)}))}); }
      }
      result=await submitTo(endpoint,input);
    } catch(e) {
      if (e instanceof RejectedSubmission) return json({job:await view(await patch(job.id,{state:"failed",error:e.message}))});
      return json({job:await view(await patch(job.id,{state:"failed",error:"Animation submission uncertain. Check RunPod before confirming another paid attempt."}))});
    }
    const started=await patch(job.id,{prediction_id:"runpod:"+result.id});
    return json({job:await view(await applyRunpod(started,{...result,status:result.status??"IN_QUEUE"}))});
  } catch { return json({error:"Could not check or save the animation. Your input is preserved; try checking again."},503); }
});
