import { expect, it, vi } from "vitest";
import { mixedBudget } from "../../supabase/functions/_shared/characterCreative";
import { prepareFilm, type PreparationServices } from "../../supabase/functions/_shared/filmPreparation";
import { advanceFilm, type Film, type FilmServices, type Shot } from "../../supabase/functions/_shared/filmEngine";
import { assemblies, draftDirections } from "../../supabase/functions/_shared/filmWorkflow";
import { filmAnimationRequest } from "../../supabase/functions/_shared/filmAnimationRequest";
import { assertPreparedShot, type DirectedChapter, type SceneRecord } from "../../supabase/functions/_shared/automaticDirection";

it.each(["chapter", "segmented", "directed"] as const)("assembles unrelated Mixed scenes in order with %s narration", async mode => {
  const sceneNarration = mode !== "chapter";
  const expressive = mode === "directed";
  const subjects = ["car on a road", "house beside a lake", "tree in a forest", "boat on a river", "clock in a classroom", "wheel in a workshop"];
  const lines = subjects.map(subject => `Now observe the ${subject}.`);
  const scenes: SceneRecord[] = subjects.map((subject, index) => ({
    id:"location-" + index, layout:subject, lighting:"Daylight", materials:"Clean cel shading",
    cast:[], props:[{id:"object-" + index, position:subject, owner:"", hand:""}], landmarks:[{id:"landmark-" + index, position:subject}],
  }));
  const plan: DirectedChapter = { scenes, shots: subjects.map((subject, index) => ({
    duration:5, line:lines[index], purpose:"Show the narrated subject", visual:subject, action:"Subject moves once",
    transition:"cut", direction:{scene_id:scenes[index].id, camera:"Wide", start_pose:"Opening " + subject,
      end_pose:"Ending " + subject, start_state:subject, end_state:subject, continuity:"independent",
      emotion:index === 0 ? "happy" : "neutral", movements:["Move once"], motion_prompt:"Move once", animation_priority:index === 0 || index === 3 ? 3 : 0, still_motion:"push"},
  })) };
  const film: Film = {id:"film", owner_id:"owner", state:"preparing", seconds:30, audio_mode:"native",
    script:lines.join(" "), image_path:"owner/style.png", scenes:[], chapters:assemblies(30, true),
    narration:expressive ? [] : [{chapter:0, path:"owner/voice.wav", seconds:30}],
    preparation:{style:"mixed", scene_narration:sceneNarration, expressive_narration:expressive, narrator_voice:expressive ? "stock_aria_en" : undefined, phase:"direction", chapter:0, authorized:false, narrated:true,
      animation_density:20, image_policy:"economy", budget:mixedBudget(30)},
  };
  let shots: Shot[] = draftDirections(film.script!, 30, film.image_path, true).map(s => ({...s, id:"shot-" + s.index, request_id:"request-" + s.index, state:"pending"}));
  const saved = new Set<string>();
  // Simulate an image saved just before its board-path update was interrupted.
  saved.add("owner/boards/shot-1-mixed-start.png");
  const illustrate = vi.fn<NonNullable<PreparationServices["illustrate"]>>(async (_source, target) => { saved.add(target); });
  const forbidden = vi.fn(async () => { throw new Error("Independent scenes must not process continuity masks or extract frames"); });
  const planner = vi.fn<PreparationServices["plan"]>(async () => plan);
  const updateFilm = async (values:Partial<Film>) => { Object.assign(film, values); };
  const updateShot = async (id:string, values:Partial<Shot>) => { Object.assign(shots.find(s => s.id === id)!, values); };
  const segment = vi.fn(async (_source:string, _target:string, start:number, end:number) => end - start);
  const narrate = vi.fn<NonNullable<PreparationServices["narrate"]>>(async (_text, _path, recovering) => {
    expect(recovering).toBe(false);
    expect(film.preparation?.task).toMatch(/^recording narration for scene /);
    return 5;
  });
  const preparation: PreparationServices = {
    load:async () => ({film, shots}), film:updateFilm, shot:updateShot, plan:planner,
    script:forbidden, observe:forbidden, draw:forbidden, review:forbidden, replan:forbidden, locate:forbidden, frameDigest:forbidden,
    exists:async path => saved.has(path), illustrate, narrationSegment:segment, narrate:expressive ? narrate : forbidden,
    install:async (_chapter, selected) => {
      film.scenes = selected.scenes;
      shots = selected.shots.map((shot,index) => ({...shot, id:"shot-" + index, index, chapter:0, request_id:"request-" + index, state:"pending", image_path:""}));
      film.chapters[0].indices = shots.map(s => s.index);
    },
  };
  for (let tick=0; tick<30 && film.state === "preparing"; tick++) await prepareFilm(preparation);
  expect(film.preparation?.phase).toBe("ready");
  expect(planner).toHaveBeenCalledTimes(1);
  expect(planner.mock.calls[0][6]).toBeUndefined(); // No chained camera mode.
  expect(forbidden).not.toHaveBeenCalled();
  expect(illustrate).toHaveBeenCalledTimes(7); // Five missing openings plus two animated endings.
  expect(illustrate.mock.calls.some(call => call[1] === "owner/boards/shot-1-mixed-start.png")).toBe(false);
  expect(shots.every(shot => shot.transition === "cut" && !shot.direction?.chain)).toBe(true);
  expect(shots.filter(shot => shot.direction?.still_motion)).toHaveLength(4);
  expect(shots.filter(shot => shot.direction?.still_motion).every(shot => !shot.board_end_path)).toBe(true);
  expect(shots.filter(shot => !shot.direction?.still_motion).every(shot => !!shot.board_end_path)).toBe(true);
  expect(() => assertPreparedShot(shots[0])).not.toThrow();

  const submitted: number[] = [];
  const stitch = vi.fn<FilmServices["stitch"]>(async () => ({state:"saving", output_url:"https://saved.test/final.mp4"}));
  const services: FilmServices = { load:async () => ({film, shots}), film:updateFilm, shot:updateShot,
    animate:async shot => {
      submitted.push(shot.index);
      const request = filmAnimationRequest(shot, film.owner_id, "uploaded");
      expect(request.model).toBe("ltx");
      expect(request.audio_enabled).toBe(false);
      expect(request.end_image_path).toBe(shot.board_end_path);
      expect(request.prompt).toContain("No speech, no dialogue");
      return {id:"job-" + shot.index, state:"ready", video_path:`owner/clip-${shot.index}.mp4`};
    }, frame:forbidden, lastFrame:forbidden, stitch,
    image:async path => "https://saved.test/" + path, video:async path => "https://saved.test/" + path,
    audio:async path => "https://saved.test/" + path, save:async (_url,key) => `owner/${key}.mp4`,
  };
  film.state = "running";
  for (let tick=0; tick<20 && film.state !== "ready"; tick++) await advanceFilm(services);
  expect(submitted).toEqual([0, 3]);
  expect(film.state).toBe("ready");
  expect(stitch).toHaveBeenCalledTimes(sceneNarration ? 7 : 1);
  const [chapter, inputs, narration] = stitch.mock.calls.at(-1)!;
  expect(chapter.key).toBe("chapter-0");
  expect(inputs.map(input => input.shot_index)).toEqual([0,1,2,3,4,5]);
  if (sceneNarration) {
    if (expressive) {
      expect(segment).not.toHaveBeenCalled();
      expect(narrate).toHaveBeenCalledTimes(6);
      expect(narrate.mock.calls.map(([line, , , emotion, , voice]) => [line, emotion, voice]))
        .toEqual(lines.map((line,index) => [line, index === 0 ? "happy" : "neutral", "stock_aria_en"]));
      expect(film.narration).toEqual([]);
    } else {
      expect(segment).toHaveBeenCalledTimes(6);
      expect(segment.mock.calls.map(call => call.slice(2))).toEqual([[0,5],[5,10],[10,15],[15,20],[20,25],[25,30]]);
    }
    expect(stitch.mock.calls.slice(0,6).map(call => call[2])).toEqual(shots.map(shot => `https://saved.test/${shot.direction?.scene_audio?.path}`));
    expect(inputs.map(input => input.url)).toEqual(shots.map(shot => `https://saved.test/${shot.direction?.scene_render?.video_path}`));
    expect(narration).toBeUndefined();
    film.state = "running";
    await advanceFilm(services);
    expect(stitch).toHaveBeenCalledTimes(7);
    expect(submitted).toEqual([0,3]);
  } else {
    expect(segment).not.toHaveBeenCalled();
    expect(inputs.map(input => input.url)).toEqual(shots.map(shot => "https://saved.test/" + (shot.direction?.still_motion ? shot.board_start_path : shot.video_path)));
    expect(narration).toBe("https://saved.test/owner/voice.wav");
  }
});
