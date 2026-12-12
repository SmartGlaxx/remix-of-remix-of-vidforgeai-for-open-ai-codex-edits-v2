import type { FilmImage, StillMotion } from "./characterCreative.ts";
import { completeFilmScenes } from "./filmSceneAssembly.ts";
import { FILM_VIDEO_CONCURRENCY, readyShots, orderedInputs, pendingExtraction, type Assembly, type FilmDirection } from "./filmWorkflow.ts";
import { assertPreparedShot, hasPreparedFrames, requiresExtraction, type EventDirection, type FrameCheck, type Preparation, type SceneRecord } from "./automaticDirection.ts";
export type Shot = FilmDirection & {id:string;request_id:string;state:string;animation_id?:string;video_path?:string;frame_path?:string;board_start_path?:string;board_end_path?:string|null;frame_job_id?:string;error?:string;direction?:EventDirection;frame_check?:FrameCheck|null;correction_attempts?:number};
export type Film = {asset_paths?:FilmImage[];id:string;owner_id:string;state:string;seconds:number;estimated_usd?:number;script?:string;image_path?:string;scenes?:SceneRecord[];preparation?:Preparation|null;audio_mode:string;narration:{chapter:number;path:string;seconds:number}[];chapters:Assembly[];final_video_path?:string;music_path?:string|null;output_history?:string[];error?:string};
export type AssemblyClip = {url:string;shot_index:number;still_motion?:StillMotion;narration_frames?:number};
export interface FilmServices {
  load():Promise<{film:Film;shots:Shot[]}>;
  film(values:Partial<Film>):Promise<void>;
  shot(id:string,values:Partial<Shot>):Promise<void>;
  animate(shot:Shot):Promise<{id:string;state:string;video_path?:string;error?:string}>;
  frame(shot:Shot,previous:Shot):Promise<{path?:string;job_id?:string;error?:string}>;
  lastFrame?(shot: Shot): Promise<{path?: string; sha256?: string; job_id?: string; error?: string}>;
  stitch(a:Assembly,inputs:AssemblyClip[],narration?:string):Promise<{job_id?:string;state:string;output_url?:string;error?:string}>;
  save(url:string,key:string):Promise<string>;
  image?(path:string):Promise<string>;
  video(path:string):Promise<string>;
  audio(path:string):Promise<string>;
}
// One bounded tick; authoritative state lives in the database, never in a browser loop.
export async function advanceFilm(s:FilmServices) {
  let {film,shots}=await s.load();
  const generating = (f:Film) => f.state==="running" || (f.state==="preparing" && f.preparation?.phase==="frames" && f.preparation.authorized);
  if(!generating(film) && film.state!=="assembling")return;
  // The primary LTX pool can run five workers. Existing films retain their original limits.
  const parallel = film.preparation?.parallel_shots === true;
  const talking = film.preparation?.style === "talking";
  const sceneNarration = film.preparation?.scene_narration === true;
  const limit = talking ? 0 : FILM_VIDEO_CONCURRENCY;
  // Inspect existing attempts first, but never create a new request ID during recovery.
  for(const shot of shots.filter(x=>["submitting","checking","queued","generating","saving"].includes(x.state)).slice(0,limit)) {
    const job=await s.animate(shot);
    await s.shot(shot.id,{animation_id:job.id,state:job.state,video_path:job.video_path,error:job.error});
    if(["failed","save_failed"].includes(job.state)) {
      await s.film({state:job.error?.toLowerCase().includes("billing")?"billing_paused":"attention",error:`Shot ${shot.index+1}: ${job.error??"Generation needs attention"}`});return;
    }
  }
  ({film,shots}=await s.load());
  if (film.preparation?.camera_mode) {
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
  for(const candidate of readyShots(shots,limit,parallel)) {
    if(!generating((await s.load()).film))return;
    let shot=shots.find(x=>x.index===candidate.index);
    if(!shot)continue;
    if(film.state==="preparing" && (!shot.direction || !hasPreparedFrames(shot)))continue;
    if (sceneNarration && !shot.direction?.scene_audio) continue;
    const previousIndex=shot.index-1;
    const previous=shots.find(x=>x.index===previousIndex);
    if (shot.direction) assertPreparedShot(shot);
    if (shot.direction?.chain) {
      const chain = shot.direction.chain;
      const incoming = requiresExtraction(shot) ? previous?.direction?.chain?.last_frame : undefined;
      if (!chain.boards || (requiresExtraction(shot) && !incoming)) continue;
      if (!shot.board_start_path) continue;
      const first_frame = incoming && previous ? { ...incoming, predecessor_id: previous.id } :
        { path: shot.board_start_path, sha256: chain.boards.start_sha256 };
      const direction = { ...shot.direction, chain: { ...chain, first_frame } };
      await s.shot(shot.id, { direction, ...(incoming ? { frame_path: incoming.path } : {}) });
      shot = { ...shot, direction, ...(incoming ? { frame_path: incoming.path } : {}) };
    } else if(requiresExtraction(shot)) {
      if(!previous?.video_path)continue;
      const frame=await s.frame(shot,previous);
      await s.shot(shot.id,{frame_path:frame.path,frame_job_id:frame.job_id,error:frame.error});
      if(frame.error && !film.preparation?.narrated && shot.direction?.single_opening && shot.board_start_path){
        const direction:EventDirection={...shot.direction,continuity:"independent",
          boundary_note:"Used the prepared camera cut because the preceding final frame was unavailable."};
        await s.shot(shot.id,{transition:"cut",direction,error:undefined});
        shot={...shot,transition:"cut",direction};
      }else{
        if(frame.error){await s.film({state:"attention",error:frame.error});return;}
        if(!frame.path)continue;
        shot={...shot,image_path:frame.path,frame_path:frame.path};
      }
    }
    await s.shot(shot.id,{state:"submitting"});
    if(!generating((await s.load()).film))return;
    const job=await s.animate(shot);
    await s.shot(shot.id,{animation_id:job.id,state:job.state,video_path:job.video_path,error:job.error});
    if(["failed","save_failed"].includes(job.state)){await s.film({state:job.error?.toLowerCase().includes("billing")?"billing_paused":"attention",error:`Shot ${shot.index+1}: ${job.error??"Generation needs attention"}`});return;}
  }
  ({film,shots}=await s.load());
  if (sceneNarration) {
    if (film.state === "preparing" && shots.some(shot => !shot.direction?.scene_audio || !shot.direction.narration_frames)) return;
    if (!(await completeFilmScenes(s, shots))) return;
    ({film,shots}=await s.load());
  }
  if(!["running","assembling"].includes(film.state)||(!talking && !shots.every(x=>x.direction?.still_motion ? x.board_start_path : x.state==="ready"&&x.video_path)))return;
  await s.film({state:"assembling"});
  const saved=new Map<number,string>();
  if (!talking) for (const shot of shots) {
    if (sceneNarration && shot.direction?.scene_render?.video_path) saved.set(shot.index, await s.video(shot.direction.scene_render.video_path));
    else if (shot.direction?.still_motion && shot.board_start_path && s.image) saved.set(shot.index,await s.image(shot.board_start_path));
    else if (shot.video_path) saved.set(shot.index,await s.video(shot.video_path));
  }
  const chapters=film.chapters.map(a=>({...a}));
  if(chapters.every(a=>a.state==="ready")) {
    if(chapters.length===1){await s.film({state:"ready",final_video_path:chapters[0].video_path,error:undefined});return;}
    const final=chapters.find(a=>a.key==="final");
    if(!final)chapters.push({key:"final",indices:chapters.map((_,i)=>i),state:"pending"});
  }
  const assembly=chapters.find(a=>a.state!=="ready");
  if(!assembly)return;
  if(assembly.state==="failed"||assembly.state==="checking"&&!assembly.job_id){await s.film({state:"attention",error:assembly.error??"Assembly submission needs reconciliation; no automatic resubmission."});return;}
  const isFinal=assembly.key==="final";
  const sources=isFinal?new Map(await Promise.all(chapters.filter(a=>a.key!=="final").map(async(a,i)=>[i,await s.video(a.video_path??"")] as const))):saved;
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
      if(assembly.state==="pending"){assembly.state="checking";await s.film({chapters});}
      const inputs = talking && !isFinal ? [] : orderedInputs(assembly,sources);
      const result=await s.stitch(assembly,inputs,narration?await s.audio(narration.path):undefined);
      Object.assign(assembly,result);
      if(result.state==="failed"){await s.film({chapters,state:"attention",error:result.error??"Stitch failed. Saved clips are retained."});return;}
      if(result.output_url){assembly.output_url=result.output_url;assembly.state="saving";}
    }
    await s.film({chapters});
    if(assembly.state==="ready"&&(isFinal||chapters.length===1))await s.film({state:"ready",final_video_path:assembly.video_path,error:undefined});
  } catch {
    assembly.state=assembly.output_url?"save_failed":"checking";
    await s.film({chapters,state:"attention",error:assembly.output_url?"Retry saving the existing completed assembly.":"Stitch submission interrupted. Reconcile the existing job; do not regenerate clips."});
  }
}
