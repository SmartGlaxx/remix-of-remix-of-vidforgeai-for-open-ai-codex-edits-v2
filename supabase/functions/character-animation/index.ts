/// <reference types="jsr:@supabase/functions-js/edge-runtime.d.ts" />
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { reserveCost } from "../_shared/filmRuntime.ts";
import { runpod, warmCharacterEngine } from "../_shared/characterLtx.ts";
import { BACKUP_ENDPOINT, PRESET, ltxInput, LTX_ENDPOINT, isRunpodJob, runpodState, ownsImage, shouldSubmit, canSave, imageError } from "./contract.ts";

const schema = z.discriminatedUnion("action", [
  z.object({action:z.literal("submit"),film_id:z.string().uuid().optional(),audio_enabled:z.boolean().default(true),request_id:z.string().uuid(),require_end_frame:z.boolean().optional(),duration:z.number().int().min(1).max(PRESET.duration).default(PRESET.duration),image_path:z.string().max(250),end_image_path:z.string().max(250).nullish().transform(path=>path??undefined),prompt:z.string().max(4000).refine(s=>s.trim().length>0),model:z.enum(["pruna","ltx"]).default("ltx"),owner_id:z.string().uuid().optional()}),
  z.object({action:z.literal("list"),owner_id:z.string().uuid().optional()}),
  z.object({action:z.literal("status"),id:z.string().uuid(),owner_id:z.string().uuid().optional()}),
]);
const url = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const admin = createClient(url, serviceKey);
const table = "character_animation_jobs";
const json = (data: unknown, status=200) => new Response(JSON.stringify(data), {status,headers:{...corsHeaders,"Content-Type":"application/json"}});
async function applyRunpod(job: any, data: any): Promise<Awaited<ReturnType<typeof patch>>> {
  const out = data.output?.output ?? data.output;
  const failed = ["FAILED","CANCELLED","TIMED_OUT"].includes(data.status);
  if ((failed || data.status==="COMPLETED" && !out?.video_url) && !job.settings?.failover) return backup(job,String(data.error??data.status).slice(0,180));
  if (data.status === "COMPLETED" && out?.video_url && job.settings?.require_end_frame &&
    out.generation_metadata?.end_frame_configured !== true) {
    return patch(job.id, {state:"failed", error:"LTX did not confirm ending-frame conditioning. Verify IMAGE_ARG and the endpoint workflow before retrying."}, job.prediction_id);
  }
  const timing = Number.isFinite(data.executionTime) && data.executionTime > 0
    ? {settings:{...job.settings,execution_ms:Math.round(data.executionTime)}} : {};
  const next = await patch(job.id,{...timing,state:runpodState(data.status),output_url:out?.video_url ?? job.output_url,error:failed ? (job.settings?.failover ? job.settings.failover.reason+"; " : "")+"LTX generation failed: "+String(data.error ?? data.status).slice(0,500) : null},job.prediction_id);
  if (data.status === "COMPLETED" && !out?.video_url) return patch(job.id,{state:"failed",error:"LTX finished but returned no video."});
  return data.status === "COMPLETED" ? save(next) : next;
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
async function submitTo(endpoint:string,input:ReturnType<typeof ltxInput>) {
  const response=await runpod(endpoint,"/run",{method:"POST",body:JSON.stringify({input})});
  if (response.status>=400 && response.status<500 && response.status!==408) {
    throw new RejectedSubmission("LTX submission HTTP "+response.status);
  }
  const result=await response.json();
  if (!result?.id) throw new Error("LTX submission HTTP "+response.status);
  return result;
}
async function backup(job:any,reason:string): Promise<Awaited<ReturnType<typeof patch>>> {
  if (Deno.env.get("CHARACTER_LTX_BACKUP_ENABLED") !== "true") {
    return patch(job.id,{state:"failed",error:"Primary LTX failed. Backup disabled. "+reason},job.prediction_id);
  }
  const settings={...job.settings,endpoint:BACKUP_ENDPOINT,failover:{from:"ltx-2.5",to:"ltx-2.3",reason}};
  // Atomically claim the sole backup attempt across browser and film worker polls.
  const {data:claimed,error}=await admin.from(table).update({settings,state:"submitting",prediction_id:null})
    .eq("id",job.id).is("settings->failover",null).neq("state","ready").select().maybeSingle();
  if(error)throw error;
  if(!claimed)return (await admin.from(table).select().eq("id",job.id).single()).data;
  let result;
  try {
    if (settings.film_id) await reserveCost(settings.film_id,job.owner_id,"clip");
    result=await submitTo(BACKUP_ENDPOINT,ltxInput(settings.duration,job.signed_input_url,job.prompt,settings.end_url,"ltx-2.3",settings.audio_enabled ?? true));
  } catch(e) {
    return patch(job.id,{state:"failed",error:"Primary LTX failed: "+reason+". Backup LTX submission failed: "+String(e)});
  }
  return applyRunpod(await patch(job.id,{prediction_id:"runpod:"+result.id}),{...result,status:result.status??"IN_QUEUE"});
}
async function refresh(job:any) {
  if(job.state==="ready"||job.state==="failed")return job;
  if(canSave(job))return save(job);
  if(!job.prediction_id){
    if (Date.now()-Date.parse(job.updated_at ?? job.created_at)>90000)
      return patch(job.id,{state:"failed",error:"Submission uncertain. Reconcile with the provider before confirming a paid retry."});
    return job;
  }
  if(!isRunpodJob(job.prediction_id))return patch(job.id,{state:"failed",error:"This previous engine has been retired. Start a new LTX take."});
  const response=await runpod(job.settings?.endpoint??LTX_ENDPOINT,"/status/"+encodeURIComponent(job.prediction_id.slice(7)));
  if (!response.ok) throw new Error("LTX status HTTP "+response.status);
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
    if (!ownsImage(owner,body.image_path)) return json({error:"Choose your own uploaded illustration."},400);
    const file = await admin.storage.from("character-inputs").info(body.image_path);
    if (file.error || !file.data) return json({error:"Upload your illustration first."},400);
    const invalid = imageError(file.data.contentType ?? file.data.metadata?.mimetype ?? "",Number(file.data.size ?? file.data.metadata?.size ?? 0));
    if (invalid) return json({error:invalid},400);
    const signed = await admin.storage.from("character-inputs").createSignedUrl(body.image_path,86400);
    if (!signed.data) return json({error:"Could not prepare the illustration."},503);
    let endUrl:string|undefined;
    if (body.require_end_frame && (bearer !== serviceKey || !body.end_image_path || body.end_image_path === body.image_path ||
        body.duration < 2 || body.duration > 5)) return json({error:"A chained clip requires distinct frames and a 2–5 second duration."},400);
    if(body.end_image_path){
      if(!ownsImage(owner,body.end_image_path))return json({error:"Choose your own ending frame"},400);
      const bucket=admin.storage.from("character-inputs");
      if(!(await bucket.info(body.end_image_path)).data)return json({error:"Ending frame is missing"},400);
      endUrl=(await bucket.createSignedUrl(body.end_image_path,86400)).data?.signedUrl;
      if(!endUrl)return json({error:"Could not prepare the ending frame"},503);
    }
    const settings = {...PRESET,...(bearer===serviceKey && body.film_id && {film_id:body.film_id}),audio_enabled:body.audio_enabled,duration:body.duration,model:"ltx",endpoint:LTX_ENDPOINT,end_url:endUrl,end_image_path:body.end_image_path,...(body.require_end_frame ? {require_end_frame:true} : {})};
    const {data:job,error} = await admin.from(table).insert({owner_id:owner,request_id:body.request_id,image_path:body.image_path,prompt:body.prompt,settings,signed_input_url:signed.data.signedUrl}).select().single();
    if (error) {
      if (error.code === "23505") {
        const {data:duplicate} = await admin.from(table).select().eq("request_id",body.request_id).eq("owner_id",owner).single();
        return duplicate ? json({job:await view(duplicate)}) : json({error:"Animation not found."},404);
      }
      throw error;
    }
    if (bearer!==serviceKey) EdgeRuntime.waitUntil(warmCharacterEngine(signed.data.signedUrl).catch(console.warn));
    let result;
    try {
      if (settings.film_id) {
        try { await reserveCost(settings.film_id,owner,"clip"); }
        catch (error) { return json({job:await view(await patch(job.id,{state:"failed",error:String(error)}))}); }
      }
      result=await submitTo(LTX_ENDPOINT,ltxInput(body.duration,signed.data.signedUrl,body.prompt,endUrl,"ltx-2.5",body.audio_enabled));
    } catch(e) {
      if (e instanceof RejectedSubmission) return json({job:await view(await backup(job,e.message))});
      return json({job:await view(await patch(job.id,{state:"failed",error:"Primary submission uncertain. Check RunPod before confirming another paid attempt."}))});
    }
    const started=await patch(job.id,{prediction_id:"runpod:"+result.id});
    return json({job:await view(await applyRunpod(started,{...result,status:result.status??"IN_QUEUE"}))});
  } catch { return json({error:"Could not check or save the animation. Your input is preserved; try checking again."},503); }
});
