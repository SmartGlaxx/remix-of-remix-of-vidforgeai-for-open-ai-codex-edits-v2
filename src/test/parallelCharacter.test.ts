import { expect, it, vi } from "vitest";
import { advanceFilm, type Film, type FilmServices, type Shot } from "../../supabase/functions/_shared/filmEngine";
import { clipProgress, filmLimits } from "../../supabase/functions/_shared/filmLimits";
import { automaticBudget } from "../../supabase/functions/_shared/automaticDirection";
import { prepareIndependent } from "../../supabase/functions/_shared/parallelPreparation";
import type { PreparationServices } from "../../supabase/functions/_shared/filmPreparation";
import { assemblies } from "../../supabase/functions/_shared/filmWorkflow";

const defaults = filmLimits(()=>undefined);
function fixture(count=6) {
  const shots = Array.from({length:count},(_,index)=>({
    id:String(index),index,chapter:Math.floor(index/3),duration:10,line:"Move.",transition:"cut",
    state:"pending",request_id:"request-"+index,board_start_path:"start-"+index,board_end_path:"end-"+index,
    direction:{scene_id:"room",continuity:"independent",single_opening:false,movements:["Walk"]},
  } as Shot));
  const film = {id:"film",owner_id:"owner",state:"preparing",seconds:count*10,
    script:shots.map(s=>s.line).join(" "),chapters:assemblies(count*10,true),scenes:[{id:"room"}],
    preparation:{schedule:"speed",style:"animated",chapter:0,authorized:true,phase:"frames",
      maxParallelShots:5,parallel_shots:true,budget:automaticBudget(count*10,"paired")}} as Film;
  const services = {
    limits:defaults,
    load:async()=>structuredClone({film,shots}),
    film:async (values:Partial<Film>)=>{Object.assign(film,structuredClone(values));},
    shot:async (id:string,values:Partial<Shot>)=>{Object.assign(shots[Number(id)],structuredClone(values));},
    animate:vi.fn(async (shot:Shot)=>({id:shot.id,state:"generating"})),
  };
  return {film,shots,services:services as unknown as FilmServices};
}

it("dispatches five simultaneously, refills after completion and uses measured GPU times",async()=>{
  const {shots,services}=fixture();
  let active=0, peak=0;
  services.animate=async shot=>{
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setTimeout(resolve,5));
    active--;
    return {id:shot.id,state:"generating"};
  };
  await advanceFilm(services);
  expect(peak).toBe(5);
  expect(shots[5].state).toBe("pending");
  services.animate=async shot=>shot.index===2
    ? {id:shot.id,state:"ready",video_path:"saved",execution_ms:105000}
    : {id:shot.id,state:"generating"};
  await advanceFilm(services);
  expect(shots[5].state).toBe("generating");
  expect(clipProgress(shots)).toMatchObject({completed:1,running:5,averageMs:105000});
  shots[0].state="queued";
  expect(clipProgress(shots)).toMatchObject({running:4,queued:1});
});

it("respects a smaller film limit and warmup, and follows configured capacity",async()=>{
  const {film,services,shots}=fixture();
  expect(defaults).toMatchObject({clips:5,stitch:1});
  expect(filmLimits(key=>key==="FILM_LTX_WORKERS"?"8":undefined,10).clips).toBe(8);
  film.preparation!.maxParallelShots=2;
  film.warmup_id="warm";
  services.warming=async()=>true;
  await advanceFilm(services);
  expect(clipProgress(shots)).toMatchObject({running:1,eta:null});
  expect(services.animate).toHaveBeenCalledOnce();
});

it("backs off per clip and pauses on the third failure with its original ID",async()=>{
  const {film,services,shots}=fixture();
  film.preparation!.maxParallelShots=1;
  const failing=vi.fn(async()=>{throw Error("network");});
  services.animate=failing;
  await advanceFilm(services);
  await advanceFilm(services);
  expect(failing).toHaveBeenCalledOnce();
  for(let retry=0;retry<2;retry++) {
    shots[0].poll_after=0;
    await advanceFilm(services);
  }
  expect(film.state).toBe("attention");
  expect(failing).toHaveBeenCalledTimes(3);
  expect(shots[0].request_id).toBe("request-0");
});

it("starts a paired clip while a later board, voice and chapter are pending",async()=>{
  const {film,services,shots}=fixture();
  shots[0].board_end_path=null;
  shots[1].board_end_path=null;
  for(const shot of shots.slice(3)) {
    delete shot.direction;
    delete shot.board_start_path;
    delete shot.board_end_path;
  }
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;});
  const narrate=vi.fn(async()=>{await wait;return 10;});
  const draw=vi.fn(async(source:string)=>{if(source==="start-1")await wait;});
  const plan=vi.fn(async()=>{await wait;return {scenes:[],shots:shots.slice(0,3)};});
  const prep={...services,narrate,draw,plan,install:vi.fn(),exists:async()=>false} as unknown as PreparationServices;
  const tick=prepareIndependent(prep,film,shots,defaults,()=>advanceFilm(services,true));
  try {
    await vi.waitFor(()=>expect(shots[0].state).toBe("generating"));
    expect(draw).toHaveBeenCalledTimes(2);
    expect(plan).toHaveBeenCalledOnce();
    expect(narrate).toHaveBeenCalledTimes(3);
    expect(shots[1].state).toBe("pending");
  } finally {release();await tick;}
  expect(shots[0].direction?.narration_frames).toBe(240);
});

it("review-only waits for successful peers on failure and keeps completed boards",async()=>{
  const {film,services,shots}=fixture();
  film.preparation!.authorized=false;
  for(const shot of shots) shot.board_end_path=null;
  const dispatch=vi.fn();
  const prep={...services,narrate:async()=>10,exists:async()=>false,
    draw:async(source:string)=>{if(source==="start-0")throw Error("Film cost cap reached");}
  } as unknown as PreparationServices;
  await expect(prepareIndependent(prep,film,shots,defaults,dispatch)).rejects.toThrow("cost cap");
  expect(shots[1].board_end_path).toBeTruthy();
  expect(shots[0].board_end_path).toBeNull();
  expect(dispatch).not.toHaveBeenCalled();
  expect(film.preparation?.task).toBeTruthy();
});

it("finishes two chapters in order through a single gateway slot without regenerating saved clips",async()=>{
  const {film,shots,services}=fixture();
  film.state="running";
  film.preparation!.phase="ready";
  film.preparation!.scene_narration=true;
  for(const shot of shots) {
    shot.state="ready";
    shot.video_path="clip-"+shot.id;
    shot.direction!.scene_audio={path:"voice-"+shot.id,seconds:10};
  }
  services.video=services.audio=async path=>"https://example.org/"+path;
  services.save=async (_url,key)=>key;
  const submitted:string[]=[];
  let active="";
  services.stitch=async (job,inputs,voice)=>{
    if(job.job_id) {
      expect(active).toBe(job.key);
      active="";
      return {state:"saving",output_url:"https://example.org/out"};
    }
    expect(active).toBe("");
    active=job.key;
    submitted.push(job.key);
    if(job.key.startsWith("scene-")) expect(voice).toContain("voice-"+job.indices[0]);
    if(job.key==="final") expect(inputs.map(i=>i.url)).toEqual(["https://example.org/chapter-0","https://example.org/chapter-1"]);
    return {state:"queued",job_id:job.key};
  };
  for(let i=0;i<35 && !film.final_video_path;i++) await advanceFilm(services);
  expect(submitted).toEqual([...shots.map(s=>"scene-"+s.request_id),"chapter-0","chapter-1","final"]);
  expect(film.final_video_path).toBe("final");
  expect(services.animate).not.toHaveBeenCalled();
});

it("plans independent chapters concurrently and keeps review-only films off the GPU",async()=>{
  const {film,shots,services}=fixture();
  const planned=structuredClone(shots.slice(0,3));
  for (const shot of shots) delete shot.direction;
  film.preparation!.authorized=false;
  const dispatch=vi.fn();
  const installed:number[]=[];
  let concurrent=0,peak=0;
  const prep={...services,plan:async()=>{
    peak=Math.max(peak,++concurrent);
    await new Promise(resolve=>setTimeout(resolve,5));
    concurrent--;
    return {scenes:[],shots:structuredClone(planned)};
  },install:async(chapter:number)=>{installed.push(chapter);}} as unknown as PreparationServices;
  await prepareIndependent(prep,film,shots,defaults,dispatch);
  expect(peak).toBe(2);
  expect(installed.sort()).toEqual([0,1]);
  expect(dispatch).not.toHaveBeenCalled();
});
