import type { HookPlan } from "./hookIntelligence.ts";
import { filmSections } from "./filmSections.ts";
import { settleWork } from "./filmLimits.ts";
import type { FilmImage, StillMotion } from "./characterCreative.ts";
import { completeFilmScenes } from "./filmSceneAssembly.ts";
import { FILM_VIDEO_CONCURRENCY, readyShots, orderedInputs, pendingExtraction, type Assembly, type FilmDirection } from "./filmWorkflow.ts";
import { assertPreparedShot, hasPreparedFrames, requiresExtraction, type EventDirection, type FrameCheck, type Preparation, type SceneRecord } from "./automaticDirection.ts";
export type Shot = FilmDirection & {started_ms?:number;render_ms?:number;poll_after?:number;poll_failures?:number;id:string;request_id:string;state:string;animation_id?:string;video_path?:string;frame_path?:string;board_start_path?:string;board_end_path?:string|null;frame_job_id?:string;error?:string;direction?:EventDirection;frame_check?:FrameCheck|null;correction_attempts?:number};
export type Film = {hook_plan?:HookPlan;stitch_sections?:Assembly[];cap_cents?:number;reserved_cents?:number;asset_paths?:FilmImage[];id:string;owner_id:string;state:string;seconds:number;estimated_usd?:number;script?:string;image_path?:string;scenes?:SceneRecord[];preparation?:Preparation|null;audio_mode:string;narration:{chapter:number;path:string;seconds:number}[];chapters:Assembly[];final_video_path?:string;music_path?:string|null;output_history?:string[];error?:string};
export type AssemblyClip = {url:string;shot_index:number;still_motion?:StillMotion;narration_frames?:number};
export interface FilmServices {
  openingClips?: boolean;
  limits?: { clips: number; stitch: number; boards?: number };
  load():Promise<{film:Film;shots:Shot[]}>;
  film(values:Partial<Film>):Promise<void>;
  shot(id:string,values:Partial<Shot>):Promise<void>;
  animate(shot:Shot):Promise<{id:string;state:string;execution_ms?:number;video_path?:string;error?:string}>;
  frame(shot:Shot,previous:Shot):Promise<{path?:string;job_id?:string;error?:string}>;
  lastFrame?(shot: Shot): Promise<{path?: string; sha256?: string; job_id?: string; error?: string}>;
  sectionAudio?(key:string,shots:Shot[]):Promise<{url:string;frames:number[]}>;
  stitch(a:Assembly,inputs:AssemblyClip[],narration?:string):Promise<{job_id?:string;state:string;output_url?:string;error?:string}>;
  save(url:string,key:string):Promise<string>;
  image?(path:string):Promise<string>;
  video(path:string):Promise<string>;
  audio(path:string):Promise<string>;
}
// One bounded tick; authoritative state lives in the database, never in a browser loop.
export async function advanceFilm(s:FilmServices, dispatchOnly = false) {
  let {film,shots}=await s.load();
  const generating = (f:Film) => f.state==="running" || (f.state==="preparing" && f.preparation?.phase==="frames" && !f.preparation.spatial_version && f.preparation.authorized);
  if(!generating(film) && film.state!=="assembling")return;
  const parallel = film.preparation?.parallel_shots === true;
  const talking = film.preparation?.style === "talking";
  const sceneNarration = film.preparation?.scene_narration === true;
  const limit = talking ? 0 : Math.min(film.preparation?.maxParallelShots ?? Infinity, s.limits?.clips ?? FILM_VIDEO_CONCURRENCY);
  async function reconcile(shot: Shot) {
    let job;
    try {
      job = await s.animate(shot);
    } catch (error) {
      const failures = (shot.poll_failures ?? 0) + 1;
      const message = error instanceof Error ? error.message : "Clip status unavailable";
      if (failures >= 3 || /cap reached|uncertain/i.test(message)) {
        await s.film({state:"attention",error:`Shot ${shot.index+1}: ${message}`});
      } else {
        await s.shot(shot.id,{poll_failures:failures,poll_after:Date.now()+4000*2**(failures-1)});
      }
      return;
    }
    const now = Date.now();
    const started = shot.started_ms ?? (job.state === "generating" ? now : undefined);
    await s.shot(shot.id,{animation_id:job.id,state:job.state,video_path:job.video_path,error:job.error,
      poll_failures:0,poll_after:undefined,started_ms:started,
      render_ms:job.state==="ready" ? job.execution_ms || (started ? now-started : undefined) : undefined});
    if (film.preparation?.schedule && job.state==="ready") {
      console.info("Character clip complete",film.id,shot.id,{executionMs:job.execution_ms,observedMs:started ? now-started : undefined});
    }
    if (["failed","save_failed"].includes(job.state)) {
      await s.film({state:job.error?.toLowerCase().includes("billing")?"billing_paused":"attention",error:`Shot ${shot.index+1}: ${job.error??"Generation needs attention"}`});
    }
  }
  const active = shots.filter(x=>["submitting","checking","queued","generating","saving"].includes(x.state) && (x.poll_after ?? 0)<=Date.now());
  if (!dispatchOnly) await settleWork(active.slice(0,limit).map(reconcile));
  ({film,shots}=await s.load());
  if (!generating(film) && film.state !== "assembling") return;
  if (!s.openingClips && film.preparation?.camera_mode) {
    const completed = pendingExtraction(shots, parallel);
    if (completed?.direction?.chain) {
      if (!s.lastFrame) throw new Error("The final-frame extractor is unavailable.");
      const result = await s.lastFrame(completed);
      const chain = { ...completed.direction.chain, extraction_job_id: result.job_id };
      if (result.path && result.sha256) chain.last_frame = { path: result.path, sha256: result.sha256 };
      await s.shot(completed.id, { direction: { ...completed.direction, chain } });
      if (result.error) {
        await s.film({ state: "attention", error: `Shot ${completed.index + 1}: ${result.error}` });
        return;
      }
      if (!parallel) return;
      // A utility job that is still running does not occupy a video slot.
      ({film,shots}=await s.load());
    }
  }
  const candidates = readyShots(shots, shots.length, parallel, s.openingClips).filter(shot =>
    (film.state !== "preparing" || shot.direction && hasPreparedFrames(shot)) &&
    (!sceneNarration || (film.preparation?.schedule==="speed" && film.preparation.style==="animated") || shot.direction?.scene_audio && (!film.preparation?.expressive_narration || shot.direction.narration_frames)));
  const slots = Math.max(0, limit - shots.filter(x=>["submitting","checking","queued","generating","saving"].includes(x.state)).length);
  await settleWork(candidates.slice(0,slots).map(async candidate => {
    let shot = candidate;
    const previousIndex=shot.index-1;
    const previous=shots.find(x=>x.index===previousIndex);
    if (shot.direction) assertPreparedShot(shot);
    if (!s.openingClips && shot.direction?.chain) {
      const chain = shot.direction.chain;
      const incoming = requiresExtraction(shot) ? previous?.direction?.chain?.last_frame : undefined;
      if (!chain.boards || (requiresExtraction(shot) && !incoming)) return;
      if (!shot.board_start_path) return;
      const first_frame = incoming && previous ? { ...incoming, predecessor_id: previous.id } :
        { path: shot.board_start_path, sha256: chain.boards.start_sha256 };
      const direction = { ...shot.direction, chain: { ...chain, first_frame } };
      await s.shot(shot.id, { direction, ...(incoming ? { frame_path: incoming.path } : {}) });
      shot = { ...shot, direction, ...(incoming ? { frame_path: incoming.path } : {}) };
    } else if(!s.openingClips && requiresExtraction(shot)) {
      if(!previous?.video_path)return;
      const frame=await s.frame(shot,previous);
      await s.shot(shot.id,{frame_path:frame.path,frame_job_id:frame.job_id,error:frame.error});
      if(frame.error && !film.preparation?.narrated && shot.direction?.single_opening && shot.board_start_path){
        const direction:EventDirection={...shot.direction,continuity:"independent",
          boundary_note:"Used the prepared camera cut because the preceding final frame was unavailable."};
        await s.shot(shot.id,{transition:"cut",direction,error:undefined});
        shot={...shot,transition:"cut",direction};
      }else{
        if(frame.error){await s.film({state:"attention",error:frame.error});return;}
        if(!frame.path)return;
        shot={...shot,image_path:frame.path,frame_path:frame.path};
      }
    }
    await s.shot(shot.id,{state:"submitting"});
    if(!generating((await s.load()).film))return;
    await reconcile(shot);
  }));
  if (dispatchOnly) return;
  ({film,shots}=await s.load());
  const sections=film.preparation?.sectionCount;
  if (sceneNarration && !sections) {
    if (!generating(film) && film.state !== "assembling") return;
    if (!(await completeFilmScenes(s, shots, film.state==="preparing"))) return;
    ({film,shots}=await s.load());
  }
  if (!generating(film) && film.state!=="assembling") return;
  const allReady = talking || shots.every(x=>x.direction?.still_motion ? x.board_start_path : x.state==="ready"&&x.video_path);
  if (!sections && (!allReady || film.state==="preparing")) return;
  if (allReady && film.state === "running") await s.film({state:"assembling", ...(film.preparation && {preparation:{...film.preparation,assemblyStartedAt:Date.now()}})});
  const chapters=(sections ? film.stitch_sections ?? filmSections(shots.length,sections) : film.chapters).map(a=>({...a}));
  const checkpoint=()=>sections ? {stitch_sections:chapters} : {chapters};
  if (sections) {
    const next=chapters.find(a=>a.state!=="ready");
    if (!next || next.key==="final") {
      if (!allReady || film.state==="preparing") return;
    } else if (!next.indices.every(index=>{
      const shot=shots.find(s=>s.index===index);
      return shot?.state==="ready" && shot.video_path && shot.direction?.scene_audio;
    })) return;
  }
  if(chapters.every(a=>a.state==="ready")) {
    const completed = chapters.find(a=>a.key==="final");
    if (completed?.video_path) { await s.film({state:"ready",final_video_path:completed.video_path}); return; }
    if(chapters.length===1){await s.film({state:"ready",final_video_path:chapters[0].video_path,error:undefined});return;}
    const final=chapters.find(a=>a.key==="final");
    if(!final)chapters.push({key:"final",indices:chapters.map((_,i)=>i),state:"pending"});
  }
  const assembly=chapters.find(a=>a.state!=="ready");
  if(!assembly)return;
  if(assembly.state==="failed"||assembly.state==="checking"&&!assembly.job_id){await s.film({state:"attention",error:assembly.error??"Assembly submission needs reconciliation; no automatic resubmission."});return;}
  const isFinal=assembly.key==="final";
  // Sign only the inputs for the current submission. Status and save ticks
  // already have a gateway job ID and never need fresh media URLs.
  const sources=new Map<number,string>();
  if (!assembly.job_id && !assembly.output_url && (!talking || isFinal)) {
    await settleWork(assembly.indices.map(async index=>{
      if (isFinal) {
        sources.set(index, await s.video(chapters[index].video_path ?? ""));
        return;
      }
      const shot=shots.find(item=>item.index===index);
      if (!shot) throw new Error("Chapter shot is missing.");
      if (sceneNarration && shot.direction?.scene_render?.video_path) sources.set(index, await s.video(shot.direction.scene_render.video_path));
      else if (shot.direction?.still_motion && shot.board_start_path && s.image) sources.set(index,await s.image(shot.board_start_path));
      else if (shot.video_path) sources.set(index,await s.video(shot.video_path));
    }));
  }
  let sectionAudio: {url:string;frames:number[]} | undefined;
  if (sections && !isFinal && !assembly.job_id && !assembly.output_url) {
    if (!s.sectionAudio) throw Error("Section narration unavailable");
    sectionAudio=await s.sectionAudio(assembly.key,assembly.indices.map(index=>shots.find(x=>x.index===index)!));
  }
  const narration=!sceneNarration&&!isFinal&&(film.audio_mode==="uploaded" || film.preparation?.narrated)?film.narration.find(n=>`chapter-${n.chapter}`===assembly.key):undefined;
  if (!sceneNarration && !isFinal && film.preparation?.narrated && !narration) {
    await s.film({state:"attention",error:"The saved chapter narration is missing. Restore it before assembly."});
    return;
  }
  try {
    if(assembly.output_url) {
      assembly.video_path=await s.save(assembly.output_url,assembly.version ? `${assembly.key}-${assembly.version}` : assembly.key);assembly.state="ready";
    } else {
      // Write intent before any paid POST. A crash without a job ID remains uncertain.
      if(assembly.state==="pending"){assembly.state="checking";await s.film({...checkpoint()});}
      const inputs = assembly.job_id || talking && !isFinal ? [] : sceneNarration && !isFinal && assembly.indices.length===1
        ? [{url:sources.get(assembly.indices[0])!,shot_index:0}] : orderedInputs(assembly,sources);
      if (sectionAudio) inputs.forEach((input,i)=>Object.assign(input,{narration_frames:sectionAudio!.frames[i]}));
      const result=await s.stitch(assembly,inputs,sectionAudio?.url ?? (!assembly.job_id && narration?await s.audio(narration.path):undefined));
      Object.assign(assembly,result);
      if(result.state==="failed"){await s.film({...checkpoint(),state:"attention",error:result.error??"Stitch failed. Saved clips are retained."});return;}
      if(result.output_url){assembly.output_url=result.output_url;assembly.state="saving";}
    }
    await s.film({...checkpoint()});
    if(film.state!=="preparing"&&assembly.state==="ready"&&(isFinal||chapters.length===1))await s.film({state:"ready",final_video_path:assembly.video_path,error:undefined});
  } catch (error) {
    if (error instanceof Error && error.message.includes("cost cap")) {
      assembly.state="pending";
      await s.film({...checkpoint(),state:"attention",error:error.message});
      return;
    }
    assembly.state=assembly.output_url?"save_failed":"checking";
    await s.film({...checkpoint(),state:"attention",error:assembly.output_url?"Retry saving the existing completed assembly.":"Stitch submission interrupted. Reconcile the existing job; do not regenerate clips."});
  }
}
