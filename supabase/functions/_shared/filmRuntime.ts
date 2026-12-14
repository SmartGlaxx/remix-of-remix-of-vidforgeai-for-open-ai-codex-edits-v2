/// <reference types="jsr:@supabase/functions-js/edge-runtime.d.ts" />
import { createClient } from "npm:@supabase/supabase-js@2";
import { filmLimits, filmRates, workerLimit, type FilmOperation } from "./filmLimits.ts";
import { requirePng } from "./pngSignature.ts";
import { imageError, LTX_ENDPOINT } from "./prunaContract.ts";
import { STITCH_ENDPOINT, stitchEnvelope } from "./stitchContract.ts";
import type { Film, Shot, FilmServices } from "./filmEngine.ts";
import type { Assembly } from "./filmWorkflow.ts";
import { sectionWav } from "./filmSections.ts";
import { narrationCue } from "./narratedCuts.ts";
import { musicForAssembly } from "./filmEditing.ts";
import { filmAnimationRequest } from "./filmAnimationRequest.ts";
import { continuityFades } from "./continuityTransition.ts";
declare global {
  const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };
}
export const backend=Deno.env.get("SUPABASE_URL")??"";
export const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";
export const admin=createClient(backend,serviceKey);
export async function wakeFilm(id?:string) {
  const r=await fetch(`${backend}/functions/v1/character-film-worker`,{method:"POST",headers:{Authorization:`Bearer ${serviceKey}`,"Content-Type":"application/json"},body:JSON.stringify({id}),signal:AbortSignal.timeout(120000)});
  await r.text();
}
export function kick(id?:string) { EdgeRuntime.waitUntil(wakeFilm(id).catch(()=>{})); }
export async function loadFilm(id:string) {
  const {data:film,error}=await admin.from("character_films").select().eq("id",id).single();
  if(error||!film)throw new Error("Film not found");
  const {data:shots,error:shotError}=await admin.from("character_film_shots").select().eq("film_id",id).eq("owner_id",film.owner_id).order("index");
  if(shotError)throw shotError;
  return {film:film as Film,shots:(shots??[]) as Shot[]};
}
async function rpcVideo(endpoint:string,path:string,body?:object) {
  const r=await fetch(`https://api.runpod.ai/v2/${endpoint}/${path}`,{method:body?"POST":"GET",headers:{Authorization:`Bearer ${Deno.env.get("RUNPOD_API_KEY")??""}`,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
  const data=await r.json();
  if(!r.ok)throw new Error(`Assembly service returned ${r.status}`);
  return data;
}
export async function signed(bucket:string,path:string,expires=86400) {
  const {data,error}=await admin.storage.from(bucket).createSignedUrl(path,expires);
  if(error||!data)throw new Error("Could not prepare saved media");return data.signedUrl;
}
export function currentLimits(requested?:number) {
  return filmLimits(name=>Deno.env.get(name),requested);
}

export async function reserveCost(id:string, owner:string, kind:FilmOperation) {
  const cents = workerLimit(Deno.env.get("FILM_"+kind.toUpperCase()+"_CENTS"),filmRates[kind]);
  const {data,error} = await admin.rpc("reserve_character_cost",{p_id:id,p_owner:owner,p_cents:cents});
  if(error) throw error;
  if(!data) throw new Error("Film cost cap reached or film paused. Saved work retained.");
}

export function filmServices(id:string,owner:string,token?:string):FilmServices {
  return {
    limits:token ? currentLimits() : undefined,
    async warming(){
      const {film}=await loadFilm(id);
      if (!film.warmup_id) return false;
      if (film.warmup_id==="starting") return Date.now()-(film.preparation?.warmup_started_at ?? 0)<30000;
      const status=await rpcVideo(LTX_ENDPOINT,"status/"+encodeURIComponent(film.warmup_id)).catch(()=>null);
      if (!status) return Date.now()-(film.preparation?.warmup_started_at ?? 0)<180000;
      if (["IN_QUEUE","IN_PROGRESS"].includes(status.status)) return true;
      await admin.from("character_films").update({warmup_id:null}).eq("id",id).eq("warmup_id",film.warmup_id);
      return false;
    },
    load:()=>loadFilm(id),
    async film(values){
      const query=admin.from("character_films").update({...values,updated_at:new Date().toISOString()}).eq("id",id).eq("owner_id",owner);
      if(token) query.eq("lease_token",token).in("state",["preparing","running","assembling"]);
      const {error}=await query.select("id").single();
      if(error)throw error;
    },
    async shot(shotId,values){const cleared=Object.fromEntries(Object.entries(values).map(([key,value])=>[key,value===undefined?null:value]));const {error}=await admin.from("character_film_shots").update(cleared).eq("id",shotId).eq("film_id",id).eq("owner_id",owner);if(error)throw error;},
    async animate(shot){
      const {data:current,error:lookupError}=await admin.from("character_animation_jobs").select().eq("request_id",shot.request_id).eq("owner_id",owner).maybeSingle();
      if (lookupError) throw lookupError;
      const context=await loadFilm(id);
      if (token && !current && !["running","preparing"].includes(context.film.state)) throw new Error("Film paused");
      const previous=context.shots.find(s=>s.index===shot.index-1);
      const body=current?{action:"status",id:current.id,owner_id:owner}:filmAnimationRequest(shot,owner,context.film.preparation?.narrated ? "uploaded" : context.film.audio_mode,previous);
      const response=await fetch(`${backend}/functions/v1/character-animation`,{method:"POST",headers:{Authorization:`Bearer ${serviceKey}`,"Content-Type":"application/json"},body:JSON.stringify({...body,film_id:token ? id : undefined}),signal:AbortSignal.timeout(100000)});
      const result=await response.json();if(!result.job)throw new Error(result.error??"Could not check the clip attempt");return {...result.job,execution_ms:result.job.settings?.execution_ms};
    },
    async frame(shot,previous){
      if(shot.frame_path)return {path:shot.frame_path};
      const endpoint=Deno.env.get("RUNPOD_GATEWAY_ENDPOINT_ID");
      if(!endpoint)return {error:"Continuation frame service is not configured. Saved clips are retained."};
      if(!shot.frame_job_id){
        // Non-video utility job only; never resubmits a Pruna prediction.
        const result=await rpcVideo(endpoint,"run",{input:{route:"capscify/extract-frame",params:{video_url:await this.video(previous.video_path??"")}}});
        return {job_id:result.id};
      }
      const result=await rpcVideo(endpoint,`status/${encodeURIComponent(shot.frame_job_id)}`);
      if(!["COMPLETED","FAILED","CANCELLED"].includes(result.status))return {job_id:shot.frame_job_id};
      const output=result.output?.output??result.output;
      if(result.status!=="COMPLETED"||!output?.last_frame_url)return {error:"Continuation frame extraction is unavailable on the deployed gateway. Deploy the extract-frame utility before continuing; existing clips remain saved."};
      const target=`${owner}/film-${id}-frame-${shot.index}.jpg`;
      const u=new URL(output.last_frame_url);
      if(u.protocol!=="https:"||!isOutputHost(u.hostname))throw new Error("Unexpected frame host");
      const r=await fetch(u,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw new Error("Frame saving failed");
      const bytes=await r.arrayBuffer();if(bytes.byteLength>10*1024*1024)throw new Error("Frame too large");
      const {error}=await admin.storage.from("character-inputs").upload(target,bytes,{contentType:"image/jpeg",upsert:true});if(error)throw error;
      return {path:target,job_id:shot.frame_job_id};
    },
    async lastFrame(shot) {
      const endpoint = Deno.env.get("RUNPOD_GATEWAY_ENDPOINT_ID") || STITCH_ENDPOINT;
      const target = `${owner}/film-${id}-chain-${shot.request_id}.png`;
      const bucket = admin.storage.from("character-inputs");
      const existing = await bucket.download(target);
      let bytes: ArrayBuffer;
      if (existing.data) {
        bytes = await existing.data.arrayBuffer();
      } else {
        const job = shot.direction?.chain?.extraction_job_id;
        if (!job) {
          const result = await rpcVideo(endpoint, "run", {input:{route:"capscify/extract-frame",params:{
            video_url:await this.video(shot.video_path!), output_format:"png",
          }}});
          return result.id ? { job_id:result.id } : { error:"Frame extraction was not accepted. Retry uses the saved clip." };
        }
        const result = await rpcVideo(endpoint, `status/${encodeURIComponent(job)}`);
        if (!["COMPLETED","FAILED","CANCELLED","TIMED_OUT"].includes(result.status)) return { job_id:job };
        const output = result.output?.output ?? result.output;
        if (result.status !== "COMPLETED" || !output?.last_frame_url)
          return { error:"Could not extract the actual final frame. Retry uses the saved clip." };
        const url = new URL(output.last_frame_url);
        if (url.protocol !== "https:" || !isOutputHost(url.hostname))
          return {error:"The frame extractor returned an unexpected storage host."};
        const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw new Error("Could not download the extracted final frame.");
        bytes = await response.arrayBuffer();
        try { requirePng(new Uint8Array(bytes)); }
        catch { return {error:"The stitch gateway needs lossless PNG frame extraction. Deploy the updated gateway, then retry."}; }
        const invalid = imageError("image/png", bytes.byteLength);
        if (invalid) return {error:invalid};
        const { error } = await bucket.upload(target, bytes, {contentType:"image/png"});
        if (error) throw error;
      }
      requirePng(new Uint8Array(bytes));
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      const sha256 = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
      return {path:target,sha256};
    },
    async sectionAudio(key,shots) {
      const bucket=admin.storage.from("film-media");
      const recordings=await Promise.all(shots.map(async shot=>{
        const path=shot.direction!.scene_audio!.path;
        if (!path.startsWith(`${owner}/narration-${id}-`)) throw Error("Invalid section recording path.");
        const {data,error}=await bucket.download(path);
        if (error || !data) throw Error("Unable to read a saved section recording.");
        return data.arrayBuffer();
      }));
      const {bytes,frames}=sectionWav(recordings);
      const path=`${owner}/narration-${id}-${key}.wav`;
      const {error}=await bucket.upload(path,bytes,{contentType:"audio/wav",upsert:true});
      if (error) throw error;
      return {url:await this.audio(path),frames};
    },
    async stitch(a:Assembly,inputs,narration){
      const context = await loadFilm(id);
      const talking = a.key !== "final" && context.film.preparation?.style === "talking";
      const endpoint = talking ? Deno.env.get("HALLO2_ENDPOINT_ID") || "sbzo98l4kq8x5x" : STITCH_ENDPOINT;
      if(!a.job_id){
        if (context.film.cap_cents) await reserveCost(id,owner,"stitch");
        try {
          const narrated = a.key !== "final" && !!context.film.preparation?.narrated &&
            (!context.film.preparation.scene_narration || a.key.startsWith("section-") || a.key.startsWith("scene-"));
          const clips = narrated && !talking ? inputs.map((input, i) => {
            const shot = context.shots.find(s => s.index === a.indices[i]);
            if (!shot) throw new Error("Chapter shot is missing.");
            const next = context.shots.find(s => s.index === shot.index + 1);
            return { ...input, ...narrationCue(shot.line),
              ...continuityFades(context.film.preparation?.continuity_transition,
                shot.direction?.continuity_fallback === true, next?.direction?.continuity_fallback === true),
              ...(!input.narration_frames && shot.direction?.narration_frames ? {narration_frames:shot.direction.narration_frames} : {}),
              ...(shot.direction?.still_motion ? {still_motion:shot.direction.still_motion} : {}) };
          }) : inputs;
          const musicPath = musicForAssembly(context.film, a.key);
          const soundtrack_url = musicPath ? await signed("film-media", musicPath) : undefined;
          const envelope=stitchEnvelope({video_clips:clips,voiceover_url:narration,soundtrack_url,...(narrated ? { narrated_cuts:true } : {})});
          // Narration replaces scene speech, instead of merely ducking a second voice.
          if(narration)envelope.input.params.preserve_clip_audio=false;
          const payload = talking ? { input:{image_url:await signed("character-inputs",context.film.image_path!),audio_url:narration,pose_weight:0.35} } : envelope;
          const result=await rpcVideo(endpoint,"run",{...payload,webhook:`${backend}/functions/v1/character-film?callback=${id}`});
          if(!result.id)return {state:"checking",error:"Stitch submission has no job ID; reconcile before retrying."};
          return {job_id:result.id,state:"queued"};
        }catch{return {state:"checking",error:"Assembly submission uncertain. Saved clips retained; no automatic resubmission."};}
      }
      const result=await rpcVideo(endpoint,`status/${encodeURIComponent(a.job_id)}`);
      if(["FAILED","CANCELLED","TIMED_OUT"].includes(result.status))return {state:"failed",error:"Stitch failed. Retry assembly from saved clips."};
      if(result.status!=="COMPLETED")return {job_id:a.job_id,state:"queued"};
      if (context.film.preparation?.schedule) console.info("Character stitch complete", id, a.key, {executionMs:result.executionTime,queueMs:result.delayTime});
      const out=result.output?.output??result.output;
      const video=out?.final_video_url??out?.video_url??out?.url;
      const error = typeof out?.error === "string" ? out.error.slice(0,350) : "The renderer returned no video.";
      return video ? {job_id:a.job_id,state:"saving",output_url:video} : {state:"failed",error};
    },
    async save(source,key){
      const u=new URL(source);if(u.protocol!=="https:"||!isOutputHost(u.hostname))throw new Error("Unexpected assembly output host");
      const path=`${owner}/film-${id}-${key}.mp4`;
      const exists=await admin.storage.from("film-media").info(path);if(exists.data)return path;
      const r=await fetch(u,{signal:AbortSignal.timeout(60000)});if(!r.ok||!r.body)throw new Error("Could not retrieve assembly");
      // Stream large films instead of holding a 30-minute MP4 in edge memory.
      const upload=await fetch(`${backend}/storage/v1/object/film-media/${path}`,{method:"POST",headers:{Authorization:`Bearer ${serviceKey}`,apikey:serviceKey,"Content-Type":"video/mp4","x-upsert":"false"},body:r.body,duplex:"half",signal:AbortSignal.timeout(90000)} as RequestInit);
      const result=await upload.text();if(!upload.ok&&!result.includes("Duplicate"))throw new Error("Saving final film failed; retained source can be retried.");return path;
    },
    async image(path){if(!path.startsWith(`${owner}/`))throw new Error("Foreign image");return signed("character-inputs",path);},
    async video(path){if(!path.startsWith(`${owner}/`))throw new Error("Foreign clip");return path.includes(`film-${id}-`)?signed("film-media",path):admin.storage.from("videos").getPublicUrl(path).data.publicUrl;},
    async audio(path){if(!path.startsWith(`${owner}/narration-`))throw new Error("Foreign narration");return signed("film-media",path);},
  };
}
function isOutputHost(host: string) {
  const storageHost = Deno.env.get("STORAGE_PUBLIC_HOST")?.trim().toLowerCase();
  return host === "ipfs.filebase.io" || host.endsWith(".s3.filebase.com")
    || host === "replicate.delivery" || host.endsWith(".replicate.delivery")
    || host.endsWith(".r2.dev") || (Boolean(storageHost) && host === storageHost)
    || host === new URL(backend).hostname;
}
