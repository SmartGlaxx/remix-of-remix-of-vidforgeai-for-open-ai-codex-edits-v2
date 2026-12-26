import { filmSections,sectionWav } from "../../supabase/functions/_shared/filmSections";
import { recordedSeconds,silentWav } from "../../supabase/functions/_shared/narratedCuts";
import { restartFilmAssembly } from "../../supabase/functions/_shared/filmEditing";
import { expect, it, vi } from "vitest";
import { advanceFilm, type Film, type FilmServices, type Shot } from "../../supabase/functions/_shared/filmEngine";
import { clipProgress, filmLimits } from "../../supabase/functions/_shared/filmLimits";
import { automaticBudget, type DirectedChapter, type SceneRecord } from "../../supabase/functions/_shared/automaticDirection";
import { prepareIndependent } from "../../supabase/functions/_shared/parallelPreparation";
import { prepareFilm, type PreparationServices } from "../../supabase/functions/_shared/filmPreparation";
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
      maxParallelShots:8,parallel_shots:true,budget:automaticBudget(count*10,"paired")}} as Film;
  const services = {
    limits:defaults,
    load:async()=>structuredClone({film,shots}),
    film:async (values:Partial<Film>)=>{Object.assign(film,structuredClone(values));},
    shot:async (id:string,values:Partial<Shot>)=>{Object.assign(shots[Number(id)],structuredClone(values));},
    animate:vi.fn(async (shot:Shot)=>({id:shot.id,state:"generating"})),
  };
  return {film,shots,services:services as unknown as FilmServices};
}

it("dispatches eight simultaneously, refills after completion and uses measured GPU times",async()=>{
  const {shots,services}=fixture(9);
  let active=0, peak=0;
  services.animate=async shot=>{
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setTimeout(resolve,5));
    active--;
    return {id:shot.id,state:"generating"};
  };
  await advanceFilm(services);
  expect(peak).toBe(8);
  expect(shots[8].state).toBe("pending");
  services.animate=async shot=>shot.index===2
    ? {id:shot.id,state:"ready",video_path:"saved",execution_ms:105000}
    : {id:shot.id,state:"generating"};
  await advanceFilm(services);
  expect(shots[8].state).toBe("generating");
  expect(clipProgress(shots)).toMatchObject({completed:1,running:8,averageMs:105000});
  shots[0].state="queued";
  expect(clipProgress(shots)).toMatchObject({running:7,queued:1});
});

it("respects the film clip limit even when a legacy warm-up ID remains",async()=>{
  const {film,services,shots}=fixture();
  expect(defaults).toMatchObject({clips:8,stitch:1,sections:6});
  expect(filmLimits(key=>key==="FILM_LTX_WORKERS"?"12":undefined,15).clips).toBe(12);
  film.preparation!.maxParallelShots=2;
  Object.assign(film, { warmup_id: "historical-runpod-job" });
  await advanceFilm(services);
  expect(clipProgress(shots)).toMatchObject({running:2,eta:null});
  expect(services.animate).toHaveBeenCalledTimes(2);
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

it.each([[false, false], [true, false], [true, true]] as const)
  ("generates each Speed opening separately with uploaded image = %s and 10-second opening-only clips = %s", async (uploaded, openingOnly) => {
  const { film, shots, services } = fixture(2);
  const suppliedImage = uploaded ? "owner/style.png" : "owner/awaiting-illustration.png";
  film.image_path = suppliedImage;
  film.scenes = [];
  Object.assign(film.preparation!, {
    phase: "scene", authorized: false, image_policy: "independent", clip_seconds: openingOnly ? 10 : undefined,
    auto_reference: !uploaded, prompt: "Cut from a studio to a garden.",
    budget: automaticBudget(20, "independent"),
  });
  const scenes = ["studio", "garden"].map(id => ({
    id, layout: id, lighting: "Diffuse daylight", materials: "Painted surfaces",
    cast: [], props: [], landmarks: [],
  } satisfies SceneRecord));
  const planned: DirectedChapter = {
    scenes,
    shots: shots.map((shot, index) => ({
      ...shot,
      visual: index ? "A leaf fills the frame" : "Wide view of the desk",
      direction: {
        ...shot.direction!, scene_id: scenes[index].id,
        camera: index ? "Macro" : "Wide", start_state: index ? "Wet leaf" : "Closed book",
      },
    })),
  };
  for (const shot of shots) {
    delete shot.direction;
    delete shot.board_start_path;
    delete shot.board_end_path;
  }
  const plan = vi.fn<PreparationServices["plan"]>(async () => structuredClone(planned));
  const generated = new Set<string>();
  const generateReference = vi.fn(async (target: string, _prompt: string) => { generated.add(target); });
  const observe = vi.fn(async () => scenes[0]);
  const draw = vi.fn(async (_source: string, target: string) => { generated.add(target); });
  const dispatch = vi.fn();
  const prep = {
    ...services, observe, plan, generateReference, draw, narrate: async () => 7,
    exists: async (path: string) => generated.has(path),
    install: async (_chapter: number, chapter: DirectedChapter) => {
      film.scenes!.push(...chapter.scenes.filter(scene => !film.scenes!.some(saved => saved.id === scene.id)));
      chapter.shots.forEach(({ visual, direction }, index) => Object.assign(shots[index], { visual, direction }));
    },
  } as unknown as PreparationServices;

  await prepareFilm(prep);
  expect(observe).toHaveBeenCalledTimes(uploaded ? 1 : 0);
  expect(generateReference).not.toHaveBeenCalled();
  for (let tick = 0; film.state === "preparing" && tick < 8; tick++) {
    await prepareIndependent(prep, film, shots, defaults, dispatch);
  }

  const openings = ["owner/boards/0-speed-start.png", "owner/boards/1-speed-start.png"];
  const endings = ["owner/boards/0-speed-end.png", "owner/boards/1-speed-end.png"];
  expect(plan.mock.calls[0][10]).toContain("Cut from a studio to a garden.");
  expect(generateReference.mock.calls).toEqual([
    [openings[0], expect.stringContaining("Wide view of the desk")],
    [openings[1], expect.stringContaining("A leaf fills the frame")],
  ]);
  expect(draw.mock.calls).toEqual(openingOnly ? [] : openings.map((opening, index) => [opening, endings[index], expect.any(String)]));
  if (openingOnly) {
    expect(plan.mock.calls[0][11]).toBe(10);
    expect(shots.every(shot=>shot.duration===10 && shot.direction?.single_opening && !shot.board_end_path)).toBe(true);
  }
  expect(film).toMatchObject({ state: "draft", image_path: uploaded ? suppliedImage : openings[0] });
  expect(film.preparation?.budget.image_calls).toBe(openingOnly ? 2 : 4);
  expect(dispatch).not.toHaveBeenCalled();
});

it("uses six consecutive sections for sixty slots and aligns audio without cutting the final sample",()=>{
  const sections=filmSections(60,6);
  expect(sections.map(s=>s.indices.length)).toEqual([10,10,10,10,10,10]);
  expect(sections.flatMap(s=>s.indices)).toEqual(Array.from({length:60},(_,i)=>i));
  const source=silentWav(1.01);
  new Uint8Array(source)[source.byteLength-1]=94;
  const {bytes,frames}=sectionWav([source,source]);
  expect(frames).toEqual([25,25]);
  expect(recordedSeconds(bytes.buffer as ArrayBuffer)).toBeCloseTo(50/24,4);
  expect(bytes[source.byteLength-1]).toBe(94);
  expect(bytes[50000+source.byteLength-1]).toBe(94);
});

it("stitches early while the next section renders and reuses the checkpoint on restart",async()=>{
  const {film,shots,services}=fixture();
  Object.assign(film.preparation!,{sectionCount:2,scene_narration:true,narrated:true});
  for(const shot of shots){
    shot.direction!.scene_audio={path:"voice-"+shot.id,seconds:10};
    if(shot.index<3) Object.assign(shot,{state:"ready",video_path:"clip-"+shot.id});
  }
  services.video=async path=>"https://example.org/"+path;
  services.sectionAudio=async(key,group)=>({url:"audio-"+key,frames:group.map(()=>240)});
  services.save=async (_source,key)=>key;
  const starts:string[]=[];
  services.stitch=async(job,inputs,voice)=>{
    if(job.job_id) return {state:"saving",output_url:"https://example.org/out"};
    starts.push(job.key);
    if(job.key==="final"){
      expect(voice).toBeUndefined();
      expect(inputs.map(i=>i.url)).toEqual(["https://example.org/section-0","https://example.org/section-1"]);
    }else{
      expect(voice).toBe("audio-"+job.key);
      expect(inputs.map(i=>i.narration_frames)).toEqual([240,240,240]);
    }
    return {state:"queued",job_id:job.key};
  };
  await advanceFilm(services);
  expect(starts).toEqual(["section-0"]);
  expect(shots[3].state).toBe("generating");
  expect(film.state).toBe("preparing");
  for(let i=0;i<4;i++) await advanceFilm(services);
  expect(film.stitch_sections?.[0].video_path).toBe("section-0");
  expect(starts).toHaveLength(1);
  film.state="running";
  film.preparation!.phase="ready";
  services.animate=async shot=>({id:shot.id,state:"ready",video_path:"clip-"+shot.id});
  for(let i=0;i<9 && !film.final_video_path;i++) await advanceFilm(services);
  expect(starts).toEqual(["section-0","section-1","final"]);
  expect(film.final_video_path).toBe("final");
  expect(restartFilmAssembly(film,1,"test").stitch_sections?.map(s=>s.state)).toEqual(["ready","pending","pending"]);
});
