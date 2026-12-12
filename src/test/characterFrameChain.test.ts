import { expect, it, vi } from "vitest";
import { mixedChapter } from "../../supabase/functions/_shared/characterCreative";
import { frameChainBudget, frameChainChapter, type FrameState } from "../../supabase/functions/_shared/characterFrameChain";
import type { DirectedEvent, SceneRecord } from "../../supabase/functions/_shared/automaticDirection";
import { advanceFilm, type Film, type FilmServices, type Shot } from "../../supabase/functions/_shared/filmEngine";
import { prepareFilm, type PreparationServices } from "../../supabase/functions/_shared/filmPreparation";
import { filmAnimationRequest } from "../../supabase/functions/_shared/filmAnimationRequest";

const scene: SceneRecord = { id:"cafe", layout:"Counter and table", lighting:"Daylight", materials:"Wood",
  cast:[{id:"host",appearance:"Blue shirt",position:"counter",facing:"barista"}],
  props:[{id:"cup",position:"counter",owner:"",hand:""}], landmarks:[{id:"counter",position:"east"}] };
const sceneState = (cup: string, holder = ""): FrameState => ({
  host:{position:"counter",holder:"",visibility:"visible"}, cup:{position:cup,holder,visibility:"visible"},
});
function event(): DirectedEvent {
  return { duration:4, line:"Daniel picks up the coffee.", purpose:"Show the handoff.", visual:"Café counter",
    action:"Take the cup", transition:"cut", direction:{ scene_id:"cafe", camera:"Counter wide",
      start_pose:"Empty hands", end_pose:"Cup in right hand", movements:["Grasp"], motion_prompt:"Close fingers around cup",
      start_state:"Cup on counter", end_state:"Cup in hand", continuity:"independent", chain:{
        camera_mode:"static", camera_end:"Counter wide", start:sceneState("counter"), end:sceneState("hand","host right"),
        changes:{cup:"Daniel grasps and lifts the cup"},
      },
    },
  };
}
function chainShots(): Shot[] {
  const a = event();
  const b = event();
  b.direction.chain!.end = sceneState("table");
  b.direction.chain!.changes = {cup:"Daniel lowers the cup to the table"};
  b.direction.end_pose = "Palm on cup at table";
  return frameChainChapter({scenes:[],shots:[a,b]},undefined,scene,"automatic").shots.map((shot,i)=>({
    ...shot,id:`shot-${i}`,index:i,chapter:i,state:"pending",request_id:`request-${i}`,image_path:`original-${i}`,
    board_start_path:`board-${i}.png`,board_end_path:`board-${i+1}.png`,
    direction:{...shot.direction,chain:{...shot.direction.chain!,boards:{start_sha256:`hash-${i}`,end_sha256:`hash-${i+1}`}}},
  }));
}

it("carries the last pose, camera and prop ownership across the next beat", () => {
  const [a,b] = chainShots();
  expect(b.transition).toBe("continue");
  expect(b.direction?.chain?.start).toEqual(a.direction?.chain?.end);
  expect(b.direction?.start_pose).toBe(a.direction?.end_pose);
  expect(b.board_start_path).toBe(a.board_end_path);
});

it("rejects a disappeared cup, an unexplained transfer, and clips beyond five seconds", () => {
  const a = event();
  delete a.direction.chain!.end.cup;
  expect(()=>frameChainChapter({scenes:[],shots:[a]},undefined,scene,"automatic")).toThrow("every cast member and prop");
  a.direction.chain!.end = sceneState("hand","host right");
  a.direction.chain!.changes = {};
  expect(()=>frameChainChapter({scenes:[],shots:[a]},undefined,scene,"automatic")).toThrow("what changes for cup");
  a.duration = 6;
  expect(()=>frameChainChapter({scenes:[],shots:[a]},undefined,scene,"automatic")).toThrow("2–5 second action; received 6 seconds");
});

it("names a missing frame chain separately from scene and camera errors", () => {
  const a = event();
  delete a.direction.chain;
  expect(() => frameChainChapter({ scenes: [], shots: [a] }, undefined, scene, "automatic"))
    .toThrow("Shot 1: include frame-chain camera, start state, end state, and changes.");
});

it("names the exact selected camera mode mismatch", () => {
  const a = event();
  expect(() => frameChainChapter({ scenes: [], shots: [a] }, undefined, scene, "moving"))
    .toThrow('Shot 1: use the selected "moving" camera mode instead of "static".');
});

it("uses one localized static edit and reuses its approved ending as the following opening", async () => {
  const shots = chainShots();
  for (const shot of shots) {
    shot.board_start_path = undefined;
    shot.board_end_path = undefined;
    shot.direction!.chain!.boards = undefined;
    shot.direction!.edit_region = {x:0.4,y:0.4,width:0.1,height:0.1};
  }
  const film = { id:"film", owner_id:"owner", state:"preparing", image_path:"reference.png", scenes:[scene],
    preparation: {camera_mode:"static",phase:"frames",chapter:0,authorized:false,budget:frameChainBudget(30)} } as Film;
  const generated = new Set<string>();
  const draw = vi.fn(async (_start:string, target:string) => { generated.add(target); });
  const services = {load:async()=>({film,shots}),film:async (values:object)=>Object.assign(film,values),
    shot:async (id:string, values:object)=>Object.assign(shots.find(s=>s.id===id)!,values),
    draw, exists:async (path:string)=>generated.has(path), frameDigest:async (path:string)=>path } as unknown as PreparationServices;
  for (let tick=0;tick<9;tick++) await prepareFilm(services);
  expect(draw).toHaveBeenCalledTimes(2);
  expect(draw.mock.calls[1][0]).toBe(shots[0].board_end_path);
  expect(shots[1].board_start_path).toBe(shots[0].board_end_path);
  expect(film.state).toBe("draft");
});

it("waits across a chapter boundary, then submits the extracted first frame and a different planned last frame", async () => {
  const shots = chainShots();
  const film = { state:"running", owner_id:"owner", preparation:{ camera_mode:"static", narrated:true },
    chapters:[{key:"chapter-0",indices:[0],state:"pending"},{key:"chapter-1",indices:[1],state:"pending"}] } as Film;
  const calls: ReturnType<typeof filmAnimationRequest>[] = [];
  const extract = vi.fn().mockResolvedValueOnce({ job_id:"extract-0" }).mockResolvedValueOnce({error:"Extraction failed"})
    .mockResolvedValueOnce({path:"actual-0.png",sha256:"actual-hash"});
  const animate = vi.fn(async (shot:Shot) => {
    calls.push(filmAnimationRequest(shot,"owner","uploaded",shots[shot.index-1]));
    return {id:shot.request_id,state:"ready",video_path:`video-${shot.index}`};
  });
  const tick = () => advanceFilm({load:async()=>({film,shots}),film:async (values:object)=>Object.assign(film,values),
    shot:async (id:string,values:object)=>Object.assign(shots.find(s=>s.id===id)!,values),lastFrame:extract,animate} as unknown as FilmServices);
  await tick(); // render first
  await tick(); // start extraction
  await tick(); // report failed extraction
  expect(calls).toHaveLength(1);
  expect(film.state).toBe("attention");
  film.state = "running";
  await tick(); // reuse saved video; no render
  expect(animate).toHaveBeenCalledTimes(1);
  shots[1].state="pending";
  // Stop immediately after the next render starts to avoid testing the separate stitch interface here.
  animate.mockImplementationOnce(async shot=>{
    calls.push(filmAnimationRequest(shot,"owner","uploaded",shots[0]));
    return {id:shot.request_id,state:"generating",video_path:""};
  });
  await tick();
  expect(calls[1]).toMatchObject({image_path:"actual-0.png",end_image_path:"board-2.png",duration:4,require_end_frame:true});
  expect(shots[1].direction?.chain?.first_frame).toEqual({path:"actual-0.png",sha256:"actual-hash",predecessor_id:"shot-0"});
});

function parallelShots(): Shot[] {
  const templates = Array.from({length:8}, (_, index) => {
    const shot = event();
    const continues = [1,2,4].includes(index);
    shot.transition = continues ? "continue" : "cut";
    shot.direction.continuity = continues ? "extracted" : "independent";
    shot.direction.camera = index < 3 ? "Counter wide" : "Counter close";
    shot.direction.end_pose = "Cup held at mark " + index;
    shot.direction.chain!.end = sceneState("mark " + index,"host right");
    return shot;
  });
  return frameChainChapter({scenes:[],shots:templates},undefined,scene,"automatic",true).shots.map((shot,index)=>{
    const start = shot.transition === "continue" ? `ending-${index-1}.png` : `opening-${index}.png`;
    const ending = `ending-${index}.png`;
    return {
      ...shot, index, chapter:0, id:`shot-${index}`, request_id:`attempt-${index}`, state:"pending",
      image_path:start,board_start_path:start,board_end_path:ending,
      direction:{...shot.direction,chain:{...shot.direction.chain!,boards:{start_sha256:start,end_sha256:ending}}},
    };
  });
}

it("allows a new view while keeping world state, and limits consecutive extracted boundaries", () => {
  const [a,b,c,d] = parallelShots();
  expect([a,b,c,d].map(s=>s.direction!.continuity)).toEqual(["independent","extracted","shared","independent"]);
  expect(c.board_start_path).toBe(b.board_end_path);
  expect(c.direction!.camera).toBe(b.direction!.chain!.camera_end);
  expect(d.direction!.camera).toBe("Counter close");
  expect(d.direction!.chain!.start.cup).toEqual(c.direction!.chain!.end.cup);
  expect(d.board_start_path).not.toBe(c.board_end_path);
});

it("prepares a fresh composition for cuts and only one storyboard image at shared boundaries", async () => {
  const shots = parallelShots().slice(0,4);
  for (const shot of shots) {
    shot.board_start_path = undefined;
    shot.board_end_path = undefined;
    shot.direction!.chain!.boards = undefined;
    shot.direction!.edit_region = {x:0.4,y:0.4,width:0.1,height:0.1};
  }
  const film = { id:"film", owner_id:"owner", state:"preparing", image_path:"reference.png", scenes:[scene],
    preparation:{camera_mode:"automatic",parallel_shots:true,phase:"frames",chapter:0,authorized:false,budget:frameChainBudget(30,true)} } as Film;
  const generated = new Set<string>();
  const draw = vi.fn(async (_source:string, target:string) => { generated.add(target); });
  const services = {load:async()=>({film,shots}),film:async (values:object)=>Object.assign(film,values),
    shot:async (id:string, values:object)=>Object.assign(shots.find(s=>s.id===id)!,values),
    draw, exists:async (path:string)=>generated.has(path), frameDigest:async (path:string)=>path } as unknown as PreparationServices;
  for (let tick=0;tick<20;tick++) await prepareFilm(services);
  expect(film.preparation?.phase).toBe("ready");
  expect(draw).toHaveBeenCalledTimes(5);
  expect(film.preparation?.budget.image_calls).toBe(5);
  expect(shots[2].board_start_path).toBe(shots[1].board_end_path);
  expect(draw).toHaveBeenCalledWith(shots[2].board_end_path,shots[3].board_start_path,expect.stringContaining("New editorial camera angle"));
});

it("fills five slots around frame extraction, then stitches once with the saved narrator", async () => {
  const shots = parallelShots();
  const film = {
    state:"running", owner_id:"owner", audio_mode:"native", preparation:{ camera_mode:"automatic", maxParallelShots:5, parallel_shots:true, narrated:true },
    chapters:[{key:"chapter-0",indices:shots.map(s=>s.index),state:"pending"}],
    narration:[{chapter:0,path:"narration.wav",seconds:32}],
  } as Film;
  const inputs = new Map<number, ReturnType<typeof filmAnimationRequest>>();
  const lastFrame = vi.fn(async (shot:Shot) => shot.direction!.chain!.extraction_job_id
    ? {job_id:`extract-${shot.index}`,path:`actual-${shot.index}.png`,sha256:`actual-hash-${shot.index}`}
    : {job_id:`extract-${shot.index}`});
  const stitch = vi.fn(async () => ({state:"saving",output_url:"https://example.com/film.mp4"}));
  const services: FilmServices = {
    load:async()=>structuredClone({film,shots}),
    film:async values=>{ Object.assign(film,values); },
    shot:async (id,values)=>{
      const shot = shots.find(s=>s.id===id);
      if (!shot) throw new Error(`Missing fixture shot ${id}`);
      Object.assign(shot,values);
    },
    frame:async()=>{ throw new Error("Prepared parallel shots must not request legacy frames"); },
    lastFrame, stitch, video:async (path:string)=>`https://saved.test/${path}`, audio:async (path:string)=>path, save:async()=>"film.mp4",
    animate:async (shot:Shot) => {
      if (inputs.has(shot.index)) return {id:shot.request_id,state:"ready",video_path:`clip-${shot.index}.mp4`};
      inputs.set(shot.index,filmAnimationRequest(shot,"owner","uploaded",shots[shot.index-1]));
      return {id:shot.request_id,state:"generating"};
    },
  };
  await advanceFilm(services);
  expect([...inputs.keys()]).toEqual([0,3,2,5,6]);
  expect(inputs.get(2)?.image_path).toBe(shots[1].board_end_path);
  expect(lastFrame).not.toHaveBeenCalled();
  await advanceFilm(services);
  expect(lastFrame).toHaveBeenCalledTimes(1);
  expect(inputs.has(1)).toBe(false);
  expect(inputs.has(7)).toBe(true);
  for (let tick=0;tick<10 && film.state!=="ready";tick++) await advanceFilm(services);
  expect(inputs.size).toBe(shots.length);
  expect(inputs.get(1)?.image_path).toBe("actual-0.png");
  expect(inputs.get(4)?.image_path).toBe("actual-3.png");
  expect(lastFrame.mock.calls.map(([shot])=>shot.index)).toEqual([0,0,3,3]);
  expect(stitch).toHaveBeenCalledTimes(1);
  expect(stitch).toHaveBeenCalledWith(expect.objectContaining({key:"chapter-0"}),shots.map(s=>({url:`https://saved.test/${s.video_path}`,shot_index:s.index})),"narration.wav");
  expect(film.final_video_path).toBe("film.mp4");
});

it("chooses priority animation within the Mixed budget and leaves the remaining beats illustrated", () => {
  const shots = Array.from({length:15}, (_, index) => {
    const shot = event();
    shot.direction.animation_priority = index >= 10 ? 3 : 0;
    return shot;
  });
  const result = mixedChapter({scenes:[],shots},60,20);
  expect(result.shots.filter(shot=>!shot.direction.still_motion)).toEqual(
    expect.arrayContaining(shots.slice(10).map(shot=>expect.objectContaining({line:shot.line,
      direction:expect.objectContaining({animation_priority:3})}))),
  );
  expect(result.shots.filter(shot=>!shot.direction.still_motion).reduce((total,shot)=>total+shot.duration,0)).toBe(20);
  expect(result.shots.slice(0,10).every(shot=>shot.transition==="cut" && shot.direction.still_motion==="push")).toBe(true);
});

it("creates a private opening for a script-only Talking Person film before preparing narration", async () => {
  const film = {
    id:"draft",owner_id:"owner",state:"preparing",seconds:30,script:"Here is the daily update.",
    image_path:"owner/awaiting-illustration.png",narration:[],chapters:[{key:"chapter-0",indices:[0,1],state:"pending"}],
    preparation:{style:"talking",auto_reference:true,narrated:true,phase:"scene",chapter:0,authorized:false,
      budget:{max_video_clips:0,max_image_calls:1,max_check_calls:0,image_calls:0,check_calls:0}},
  } as Film;
  const generateReference = vi.fn(async()=>{});
  const narrate = vi.fn(async()=>30);
  const observe = vi.fn();
  const draw = vi.fn();
  const services = {
    load:async()=>({film,shots:[]}), film:async(values:object)=>{Object.assign(film,values);},
    exists:async()=>false,generateReference,narrate,observe,draw,
  } as unknown as PreparationServices;
  for(let tick=0;tick<6;tick++) await prepareFilm(services);
  expect(generateReference).toHaveBeenCalledExactlyOnceWith("owner/film-draft-reference.png",expect.stringContaining("mouth fully visible"));
  expect(narrate).toHaveBeenCalledExactlyOnceWith(film.script,"owner/narration-draft-0.wav",false);
  expect(observe).not.toHaveBeenCalled();
  expect(draw).not.toHaveBeenCalled();
  expect(film.state).toBe("draft");
  expect(film.image_path).toBe("owner/film-draft-reference.png");
});

it("plans a minute over two worker ticks and carries the installed ending into the second request", async () => {
  const { draftDirections, assemblies } = await import("../../supabase/functions/_shared/filmWorkflow");
  const line = event().line;
  const script = Array(12).fill(line).join(" ");
  const film = { id:"film", state:"preparing", seconds:60, script, scenes:[scene],
    narration:[], chapters:assemblies(60, true),
    preparation:{phase:"direction", chapter:0, camera_mode:"static", budget:frameChainBudget(60)} } as Film;
  let shots: Shot[] = draftDirections(script, 60, "", true).map(s => ({
    ...s, id:String(s.index), request_id:"", state:"pending",
  }));
  const plan = vi.fn<PreparationServices["plan"]>(async () => ({
    scenes:[], shots:Array.from({length:6}, (_, i) => {
      const shot = event();
      shot.direction.end_pose = i % 2 ? "Cup held at chest height" : "Cup raised to lips";
      return { ...shot, duration:5 };
    }),
  }));
  const services = { load:async () => ({ film, shots }), plan,
    film:async (values:Partial<Film>) => { Object.assign(film, values); },
    install:async (chapter:number, result: Awaited<ReturnType<PreparationServices["plan"]>>) => {
      const first = chapter * 6;
      const installed = result.shots.map((s,i) => ({
        ...s, chapter, index:first+i, id:String(first+i), request_id:"", image_path:"", state:"pending",
      }));
      const later = shots.filter(s => s.chapter > chapter).map(s => ({ ...s, index:s.index + 3 }));
      shots = [...shots.filter(s => s.chapter < chapter), ...installed, ...later];
      film.chapters.forEach((c,i) => { c.indices = shots.filter(s => s.chapter === i).map(s => s.index); });
    },
  } as unknown as PreparationServices;
  await prepareFilm(services);
  expect(plan).toHaveBeenCalledTimes(1);
  expect(plan.mock.calls[0][3]).toBeUndefined();
  const ending = shots[5];
  await prepareFilm(services);
  expect(plan.mock.calls.map(call => call[1])).toEqual([30, 30]);
  expect(plan.mock.calls[1][3]).toBe(ending);
  expect(shots[6].direction?.chain?.start).toEqual(ending.direction?.chain?.end);
  expect(shots[6].direction?.start_pose).toBe(ending.direction?.end_pose);
  expect(shots[6].direction?.camera).toBe(ending.direction?.chain?.camera_end);
});

it("reattaches an interrupted ending-frame upload without redrawing or reserving another image", async () => {
  const [shot] = chainShots();
  shot.board_end_path = undefined;
  const opening = shot.board_start_path!;
  const budget = { ...frameChainBudget(30), image_calls: 1 };
  const film = {
    id: "film", owner_id: "owner", state: "preparing", image_path: opening, scenes: [scene],
    preparation: { camera_mode: "static", phase: "frames", chapter: 0, authorized: false, budget, task: "ending frame " + shot.id },
  } as Film;
  const draw = vi.fn();
  let stored = false;
  const exists = vi.fn(async () => stored);
  const services = {
    load: async () => ({ film, shots: [shot] }),
    film: async (values: Partial<Film>) => { Object.assign(film, values); },
    shot: async (_id: string, values: Partial<Shot>) => { Object.assign(shot, values); },
    draw, exists, frameDigest: async (path: string) => path,
  } as unknown as PreparationServices;
  await expect(prepareFilm(services)).rejects.toThrow("No automatic duplicate request");
  stored = true;
  await prepareFilm(services);
  expect(film.preparation?.task).toBeNull();
  await prepareFilm(services);
  expect(shot.board_end_path).toMatch(/^owner\/boards\/shot-0-chain-[a-f0-9]+\.png$/);
  expect(exists.mock.calls[0]).toEqual([shot.board_end_path]);
  expect(film.preparation?.budget.image_calls).toBe(1);
  expect(draw).not.toHaveBeenCalled();
});
