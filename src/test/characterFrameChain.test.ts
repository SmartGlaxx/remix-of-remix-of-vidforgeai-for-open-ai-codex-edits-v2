import { expect, it, vi } from "vitest";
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
  expect(()=>frameChainChapter({scenes:[],shots:[a]},undefined,scene,"automatic")).toThrow("2–5 second");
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
