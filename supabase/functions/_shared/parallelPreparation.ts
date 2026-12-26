import { assertPreparedShot, cutDirectedChapter, hasPreparedFrames, reservePreparationCall, sceneFramePrompt, validateDirectedChapter, type Preparation } from "./automaticDirection.ts";
import { independentOpeningPrompt, mixedChapter, mixedScenePrompt } from "./characterCreative.ts";
import type { Film, Shot } from "./filmEngine.ts";
import type { PreparationServices } from "./filmPreparation.ts";
import { settleWork, type filmLimits } from "./filmLimits.ts";
import { NARRATION_FPS, spokenBeats } from "./narratedCuts.ts";
import { checkedScript } from "./spokenScript.ts";
import { normalizeNarrationEmotion } from "./narrationEmotion.ts";
import { characterImageStyle } from "./characterImageStyles.ts";

type Work = { name: string; run(): Promise<void> };

// The film lease owns one bounded wave. Each provider writes its own asset.
// Serialize chapter installs (which renumber later rows) and dispatch decisions only.
export async function prepareIndependent(s: PreparationServices, film: Film, shots: Shot[],
  limits: ReturnType<typeof filmLimits>, dispatch: (poll?:boolean) => Promise<void>) {
  const p: Preparation = { ...film.preparation!, phase:"frames" };
  if (p.task) throw new Error("Interrupted work needs confirmation before retry. Saved assets are retained.");
  const mixed = p.style === "mixed";
  const independentArt = p.image_policy === "independent";
  const imageStyle = characterImageStyle(p.image_style);
  const visualBrief = independentArt ? [imageStyle?.direction, p.topic, p.prompt, p.image_prompt].filter(Boolean).join("\n").slice(0, 9500) : undefined;
  const work: Work[] = [];
  const lines = spokenBeats(checkedScript(film.script ?? ""), film.chapters.length);
  const groups = film.chapters.map((_, index) => shots.filter(shot => shot.chapter === index));
  const missing = groups.flatMap((group,i) => group.some(shot => !shot.direction) ? [i] : []);
  let installs = Promise.resolve();
  for (const chapter of missing.slice(0, limits.chapters)) {
    work.push({name:"plan " + chapter, async run() {
      const group = groups[chapter];
      const seconds = p.clip_seconds ? group.length * p.clip_seconds : group.reduce((sum,shot) => sum + shot.duration, 0);
      const max = p.clip_seconds ? group.length : Math.ceil(seconds / (mixed ? 5 : 10));
      const line = lines[chapter];
      const directed = await s.plan(spokenBeats(line,group.length),seconds,film.scenes ?? [],undefined,
        max,false,undefined,true,mixed,p.voice_emotion,visualBrief,p.clip_seconds);
      const plan = cutDirectedChapter(directed);
      // Concurrent planners can assign the same name to different new locations.
      // Keep existing shared IDs and scope new ones to this chapter.
      if (mixed || independentArt) {
        const mode = mixed ? "mixed" : "speed";
        const names = new Map(plan.scenes
          .filter(scene=>!film.scenes?.some(saved=>saved.id===scene.id))
          .map((scene,i)=>[scene.id,`${mode}_${chapter}_${i}`] as const));
        for (const scene of plan.scenes) scene.id=names.get(scene.id) ?? scene.id;
        for (const {direction} of plan.shots) direction.scene_id=names.get(direction.scene_id) ?? direction.scene_id;
      }
      if (p.clip_seconds && (plan.shots.length !== group.length || plan.shots.some(shot=>shot.duration !== p.clip_seconds)))
        throw new Error("The director must return one planned shot per 10-second clip.");
      if (p.clip_seconds) plan.shots.forEach(shot=>{ shot.direction.single_opening = false; });
      if (!mixed && !p.clip_seconds) {
        if (plan.shots.length!==group.length) throw Error("Expected one independent shot per planned slot.");
        plan.shots.forEach((shot,i)=>{
          shot.duration=Math.max(2,group[i].duration);
          shot.direction.single_opening=false;
        });
      }
      validateDirectedChapter(plan,seconds,max,undefined,film.scenes);
      if (plan.shots.map(shot=>shot.line).join(" ").replace(/\s+/g," ").trim() !== line.replace(/\s+/g," ").trim())
        throw new Error("The planner changed the saved narration.");
      installs = installs.then(() => s.install(chapter,plan));
      await installs;
    }});
  }

  const directed = shots.filter(shot => shot.direction);
  for (const shot of directed.filter(shot => !shot.direction!.scene_audio).slice(0,limits.voices)) {
    work.push({name:"voice " + shot.id, async run() {
      const path = `${film.owner_id}/narration-${film.id}-scene-${shot.id}.wav`;
      const emotion = normalizeNarrationEmotion(shot.direction!.emotion ?? p.voice_emotion);
      const seconds = await s.narrate!(shot.line,path,false,emotion,shot.duration,p.narrator_voice);
      await s.shot(shot.id,{direction:{...shot.direction!,emotion,scene_audio:{path,seconds},
        ...(!mixed && {narration_frames:Math.max(1,Math.round(seconds*NARRATION_FPS))})}});
    }});
  }
  // A Mixed chapter needs all its measured lines for the animation allowance.
  // Other chapters can already be rendering.
  if (mixed) for (const group of groups) {
    if (!group.every(shot=>shot.direction?.scene_audio) || group.every(shot=>shot.direction?.narration_frames)) continue;
    const frames = group.map(shot=>Math.max(1,Math.round(shot.direction!.scene_audio!.seconds*NARRATION_FPS)));
    const measured = group.map(shot=>({...shot,direction:shot.direction!}));
    const plan = mixedChapter({scenes:[],shots:measured},0,p.animation_density ?? 20,true,frames);
    await settleWork(group.map(async (shot,i)=>{
      shot.direction = plan.shots[i].direction;
      await s.shot(shot.id,{direction:shot.direction});
    }));
  }

  const boards = directed.filter(shot=>!hasPreparedFrames(shot) && (!mixed || shot.direction?.narration_frames));
  boards.sort((a,b)=>Number(!!b.board_start_path)-Number(!!a.board_start_path));
  for (const shot of boards.slice(0,limits.boards)) {
    const scene = film.scenes?.find(item=>item.id===shot.direction!.scene_id);
    if (!scene) throw new Error("Missing saved scene.");
    const ending = Boolean(shot.board_start_path);
    const side = ending ? "end" : "start";
    const source = shot.board_start_path || film.image_path!;
    const freshOpening = independentArt && !ending;
    const useReference = !mixed && !independentArt && !ending && shot.index===0;
    const target = useReference ? source : `${film.owner_id}/boards/${shot.id}-speed-${side}.png`;
    const draw = !useReference && !await s.exists(target);
    if (draw) p.budget = reservePreparationCall(p.budget,"image");
    p.boardsStartedAt ??= Date.now();
    work.push({name:side+" "+shot.id, async run() {
      if (draw) {
        if (mixed) await s.illustrate!(source,target,mixedScenePrompt(scene,shot,side,p.image_prompt,p.image_style),shot.direction!.still_motion ? "low" : "medium");
        else if (freshOpening) {
          if (!s.generateReference) throw new Error("Scene artwork generation is unavailable.");
          await s.generateReference(target, independentOpeningPrompt(scene,shot,p.image_prompt));
        }
        else await s.draw(source,target,sceneFramePrompt(scene,shot.direction!,side));
      }
      // Keep the film thumbnail available when the user supplied no image.
      if (freshOpening && shot.index === 0 && p.auto_reference && film.image_path?.endsWith("/awaiting-illustration.png")) {
        await s.film({image_path:target});
      }
      await s.shot(shot.id,ending ? {board_end_path:target} : {image_path:target,board_start_path:target});
    }});
  }
  if (!work.length) {
    for (const shot of shots) {
      assertPreparedShot(shot);
      if (!shot.direction?.narration_frames) throw new Error("Missing scene timing.");
    }
    await s.film({state:p.authorized ? "running":"draft",preparation:{...p,chapter:groups.length,phase:"ready",task:null}});
    return;
  }
  p.chapter = missing[0] ?? groups.length;
  await s.film({preparation:{...p,task:"parallel preparation",activeTasks:work.map(task=>task.name)}});
  // Keep checking the GPU queue while slower chapter/image calls are outstanding.
  // A single drain owns admission so simultaneous completions cannot overfill it.
  let pending = false;
  let poll = false;
  let failure: unknown;
  let draining: Promise<void> | undefined;
  function wake(check = false) {
    if (failure || !p.authorized) return;
    pending = true;
    poll ||= check;
    draining ??= (async()=>{
      while (pending && !failure) {
        pending = false;
        const checkStatus = poll;
        poll = false;
        try { await dispatch(checkStatus); }
        catch (error) { failure = error; }
      }
      draining = undefined;
    })();
  }
  const timer = p.authorized && directed.length ? setInterval(()=>wake(true),5000) : undefined;
  try {
    await settleWork(work.map(async task=>{
      try {
        await task.run();
        if (task.name.startsWith("end ") || mixed && task.name.startsWith("start ")) wake();
      } catch (error) {
        failure ??= error;
        throw error;
      }
    }));
  } finally {
    clearInterval(timer);
    await draining;
  }
  if (failure) throw failure;
  await s.film({preparation:{...p,task:null,activeTasks:undefined}});
}
