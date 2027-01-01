import type { MonetizationPlatform } from "./monetizationPlatforms.ts";
import { candidateFromSpec } from "./hookPlanning.ts";
import type { HookCandidate, RetentionPlan } from "./hookIntelligence.ts";
import { prepareSpatialBoards } from "./spatialBoards.ts";
import { runtimeScriptUpdate } from "./filmScriptRuntime.ts";
import type { draftDirections } from "./filmWorkflow.ts";
import type { MasterComponentSheet, SpatialContext } from "./spatialChaining.ts";
import { narrationTokens } from "./narrationPerformance.ts";
import { normalizeNarrationEmotion, type NarrationEmotion } from "./narrationEmotion.ts";
import { filmImagePrompt, mixedChapter, mixedScenePrompt } from "./characterCreative.ts";
import { chainedFramePrompt, frameChainChapter, type CameraMode } from "./characterFrameChain.ts";
import { NARRATION_FPS, spokenBeats } from "./narratedCuts.ts";
import { checkedScript } from "./spokenScript.ts";
import { openingTag, tightRegion, validRegion, type EditRegion } from "./frameMask.ts";
import type { Film, Shot } from "./filmEngine.ts";
import { anchorDirectedChapter, cutDirectedChapter, performanceChapter, singleOpening, retiredReviewPhase, assertPreparedShot, reservePreparationCall, sceneFramePrompt, validateDirectedChapter, type DirectedChapter, type FrameEditReceipt, type FrameCheck, type Preparation, type SceneRecord } from "./automaticDirection.ts";

export interface PreparationServices {
  commitScript?(values: Partial<Film>, directions: ReturnType<typeof draftDirections>): Promise<void>;
  spatialRoster?(context: SpatialContext, scene: SceneRecord, mode: CameraMode): Promise<MasterComponentSheet>;
  boardLimit?: number;
  spatialPlan?(context: SpatialContext, lines: string[], seconds: number, scene: SceneRecord, mode: CameraMode, emotion?: NarrationEmotion): Promise<DirectedChapter & { master_components: MasterComponentSheet }>;
  load(): Promise<{ film: Film; shots: Shot[] }>;
  film(values: Partial<Film>): Promise<void>;
  shot(id: string, values: Partial<Shot>): Promise<void>;
  script(topic: string, seconds: number, opening?:HookCandidate, platform?: MonetizationPlatform): Promise<{script:string;adjustedSeconds:number;retention?:RetentionPlan;chapterAnchors?:string[]}>;
  narrate?(text: string, path: string, recoverOnly: boolean, emotion?: NarrationEmotion, silentSeconds?: number, voice?: string): Promise<number>;
  narrationSegment?(source: string, target: string, start: number, end: number): Promise<number>;
  generateReference?(path: string, prompt: string): Promise<void>;
  illustrate?(source: string, target: string, prompt: string, quality: "low" | "medium"): Promise<void>;
  observe(path: string, script: string, spatial?: boolean): Promise<SceneRecord>;
  plan(lines: string[], seconds: number, scenes: SceneRecord[], previous?: Shot, maxShots?: number, adaptiveAction?:boolean, cameraMode?:CameraMode, parallelShots?:boolean, mixed?:boolean, defaultEmotion?:NarrationEmotion, independentVisualBrief?: string, clipSeconds?: 10, opening?:HookCandidate, platform?: MonetizationPlatform): Promise<DirectedChapter>;
  replan(shots: Shot[], scene: SceneRecord, check: FrameCheck): Promise<DirectedChapter>;
  install(chapter: number, plan: DirectedChapter): Promise<void>;
  draw(source: string, target: string, prompt: string, region?: FrameCheck["edit_region"], spatial?: boolean): Promise<void | FrameEditReceipt>;
  locate(opening: string, shot: Shot): Promise<EditRegion | null>;
  frameDigest?(path: string, encoded?: boolean): Promise<string>;
  exists(path: string): Promise<boolean>;
  review(shot: Shot, scene: SceneRecord): Promise<FrameCheck>;
}

async function endingFrameTarget(film: Film, shot: Shot, preparation: Preparation) {
  const opening = await openingTag(shot.board_start_path!);
  const prefix = `${film.owner_id}/boards/${shot.id}`;
  if (preparation.camera_mode) return `${prefix}-chain-${opening}.png`;
  if (preparation.style === "mixed") return `${prefix}-mixed-end-${opening}.png`;
  return `${prefix}-auto-end-masked-${opening}-${shot.correction_attempts ?? 0}-r${preparation.frame_revision ?? 0}.png`;
}

// One provider operation per durable tick. Intent and allowance are saved BEFORE each call.
export async function prepareFilm(s: PreparationServices) {
  const { film, shots } = await s.load();
  const p = film.preparation;
  if (film.state !== "preparing" || !p) return;
  const economy = Boolean(p.image_policy) && (p.shot_style === "cuts" || p.shot_style === "adaptive");
  const independentArt = p.image_policy === "independent";
  const independentMixed = p.style === "mixed" && !p.camera_mode;
  if (retiredReviewPhase(p)) {
    await s.film({ preparation: { ...p, phase: "frames", task: null } });
    return;
  }
  const voiceTask = "recording narration for chapter " + (p.chapter + 1);
  const recoverVoice = p.narrated && p.phase === "direction" && p.task === voiceTask;
  const sceneVoiceTask = (shot: Shot) => "recording narration for scene " + shot.id;
  const recoverSceneVoice = p.expressive_narration && p.phase === "frames" && shots.some(shot => p.task === sceneVoiceTask(shot));
  if (p.task && !recoverVoice && !recoverSceneVoice) {
    if (p.phase === "frames" && p.task.startsWith("ending frame ")) {
      const shot = shots.find(shot => p.task === "ending frame " + shot.id);
      if (shot?.board_start_path && await s.exists(await endingFrameTarget(film, shot, p))) {
        // A crash after upload can be reconciled without another provider call or reservation.
        await s.film({ preparation: { ...p, task: null, located_ending: undefined } });
        return;
      }
    }
    throw new Error("Preparation was interrupted during " + p.task + ". No automatic duplicate request was sent; saved work is retained.");
  }
  const edits = [...(p.edits ?? [])];
  const persist = async (next: Preparation) => s.film({ preparation: { ...next, edits } });
  const draw: PreparationServices["draw"] = async (...args) => { const receipt = await s.draw(...args); if (receipt) edits.push(receipt); return receipt; };
  async function endingRegion(shot: Shot, state: Preparation) {
    const opening = shot.board_start_path;
    if (!opening) throw new Error("An opening frame is required to localize movement.");
    if (tightRegion(shot.direction?.edit_region)) return { region: shot.direction.edit_region, budget: state.budget };
    const previous = edits.find(edit => edit.source === opening && edit.target === shot.board_end_path);
    if (tightRegion(previous?.edit_region)) return { region: previous.edit_region, budget: state.budget };
    // Check image allowance before spending a vision call. The caller reserves the image before drawing.
    reservePreparationCall(state.budget, "image");
    const budget = reservePreparationCall(state.budget, "check");
    await persist({ ...state, budget, task: "localizing movement " + shot.id });
    const region = await s.locate(opening, shot);
    // Broad movement falls back to a whole-frame ending edit; frame review still checks continuity.
    return { region: validRegion(region) ? region : null, budget };
  }
  if (p.phase === "script") {
    await persist({ ...p, task: "script" });
    const brief = [p.topic,p.prompt].filter(Boolean).join("\nCreative direction: ");
    const scriptBrief = brief + (p.style === "talking" ? "\nWrite spoken lines for one on-camera speaker. Follow the requested news, microphone or podium format." : "");
    const opening = film.hook_plan && !film.hook_plan.selected.userAuthored ? candidateFromSpec(film.hook_plan.selected) : undefined;
    const written = p.monetizationPlatform ? await s.script(scriptBrief, film.seconds, opening, p.monetizationPlatform)
      : opening ? await s.script(scriptBrief, film.seconds, opening) : await s.script(scriptBrief, film.seconds);
    const update = runtimeScriptUpdate(film, shots, written);
    if (update.directions) {
      if (!s.commitScript) throw new Error("Runtime resizing is unavailable. The written script has not been installed.");
      await s.commitScript(update.values, update.directions);
    } else await s.film(update.values);
    return;
  }
  if (p.phase === "scene") {
    if (independentArt && p.auto_reference) {
      await persist({ ...p, phase: "direction", task: null });
      return;
    }
    if (p.spatial_version && p.auto_reference) {
      // There is no supplied picture to inspect. Plan the whole cast from the
      // story first, then generate the roster's opening once as the master.
      const scene: SceneRecord = { id: "stage", layout: p.image_prompt?.slice(0, 1800) || "Establish the setting described by the story",
        lighting: "Consistent motivated lighting", materials: "Keep materials consistent with the setting",
        cast: [], props: [], landmarks: [] };
      await s.film({ scenes: [scene], preparation: { ...p, phase: "direction", task: null } });
      return;
    }
    if (p.auto_reference && film.image_path?.endsWith("/awaiting-illustration.png")) {
      if (!s.generateReference) throw new Error("Image generation is unavailable.");
      const path = `${film.owner_id}/film-${film.id}-reference.png`;
      let budget = p.budget;
      if (!(await s.exists(path))) {
        budget = reservePreparationCall(budget,"image");
        await persist({ ...p, budget, task: "generating reference picture" });
        await s.generateReference(path, filmImagePrompt([p.image_prompt && "Art direction: " + p.image_prompt,p.topic,p.prompt,film.script].filter(Boolean).join("\n"),p.style==="talking"));
      }
      await s.film({ image_path: path, preparation: { ...p, budget, task: null } });
      return;
    }
    if (p.style === "talking") {
      await persist({ ...p, phase:"direction", task:null });
      return;
    }
    // Reuse a saved inspection of this exact opening image instead of paying for it again.
    const saved = film.image_path && (film.scenes ?? []).find((scene: { reference_path?: string }) => scene.reference_path === film.image_path);
    if (saved) { await persist({ ...p, phase: "direction", task: null }); return; }
    const budget = reservePreparationCall(p.budget, "check");
    await persist({ ...p, budget, task: "reference scene inspection" });
    const scene = await s.observe(film.image_path ?? "", film.script ?? "", !!p.spatial_version);
    await s.film({ scenes: [{ ...scene, reference_path: film.image_path }], preparation: { ...p, budget, phase: "direction", task: null } });
    return;
  }
  if (p.phase === "direction") {
    const chapter = film.chapters[p.chapter];
    if (!chapter) { await persist({ ...p, phase: "frames", task: null }); return; }
    const group = shots.filter(shot => shot.chapter === p.chapter);
    const chapterSeconds = p.clip_seconds ? group.length * p.clip_seconds : group.reduce((sum, shot) => sum + shot.duration, 0);
    // Use script slices by chapter, not stale generic lines after topic writing.
    const script = checkedScript(film.script ?? "");
    const words = narrationTokens(script);
    const line = p.narrated ? spokenBeats(script, film.chapters.length)[p.chapter] :
      words.slice(Math.floor(p.chapter * words.length / film.chapters.length),
        Math.floor((p.chapter + 1) * words.length / film.chapters.length)).join(" ");
    if (p.narrated && !p.expressive_narration && !film.narration.some(track => track.chapter === p.chapter)) {
      if (!s.narrate) throw new Error("Chapter narration is unavailable.");
      const path = `${film.owner_id}/narration-${film.id}-${p.chapter}.wav`;
      await persist({ ...p, task: voiceTask });
      const seconds = p.voice_emotion || p.narrator_voice ? await s.narrate(line, path, !!recoverVoice, p.voice_emotion, undefined, p.narrator_voice)
        : await s.narrate(line, path, !!recoverVoice);
      await s.film({ narration: [...film.narration, { chapter: p.chapter, path, seconds }],
        preparation: { ...p, task: null } });
      return;
    }
    if (p.style === "talking") {
      await persist({ ...p, chapter:p.chapter + 1, task:null });
      return;
    }
    const previousIndex = film.chapters[p.chapter - 1]?.indices.at(-1);
    const previous = previousIndex === undefined ? undefined : shots.find(shot => shot.index === previousIndex);
    await persist({ ...p, task: "direction chapter " + (p.chapter + 1) });
    const lines = spokenBeats(line, group.length);
    const maxShots = p.clip_seconds ? group.length : p.camera_mode ? Math.ceil(chapterSeconds / 3) : Math.ceil(chapterSeconds / (independentMixed ? 5 : economy ? 10 : 5));
    const recording = film.narration?.find(track => track.chapter === p.chapter);
    const directionTarget = !p.clip_seconds && (p.camera_mode || independentMixed) && recording ? Math.max(2, Math.min(120, Math.round(recording.seconds))) : chapterSeconds;
    if (p.spatial_version === 1) {
      const scene = film.scenes?.[0];
      if (!scene || !p.camera_mode || !s.spatialPlan) throw new Error("Spatial planner unavailable.");
      if (p.chapter && (!previous?.direction?.spatial || !p.master_components)) throw new Error("Missing spatial chapter handoff.");
      if (!p.master_components && s.spatialRoster) {
        await persist({...p,task:"asset roster"});
        const master_components = await s.spatialRoster({story:script,art_direction:p.image_prompt},scene,p.camera_mode);
        await persist({...p,master_components,task:null});
        return;
      }
      const plan = await s.spatialPlan({ story: script, art_direction: p.image_prompt, master_components: p.master_components,
        previous_end: previous?.direction?.spatial?.end_coordinates, previous_camera: previous?.direction?.chain?.camera_end },
        lines, chapterSeconds, scene, p.camera_mode, p.voice_emotion);
      validateDirectedChapter(plan, chapterSeconds, maxShots, previous, film.scenes);
      if (plan.shots.map(shot => shot.line).join(" ").trim().replace(/\s+/g, " ") !== line.trim().replace(/\s+/g, " "))
        throw new Error("Spatial direction changed the narration.");
      await s.install(p.chapter, plan);
      await persist({ ...p, master_components: plan.master_components, chapter: p.chapter + 1, task: null });
      return;
    }
    const opening = p.chapter === 0 && film.hook_plan?.selected;
    const openingArgs = opening ? [{...candidateFromSpec(opening),openingNarration:opening.openingNarration.slice(0,220)}] as const : [];
    const directed = await s.plan(lines, directionTarget, film.scenes ?? [], previous, economy || p.camera_mode || independentMixed ? maxShots : undefined, p.shot_style==="adaptive", p.camera_mode, p.parallel_shots, p.style === "mixed", p.voice_emotion, undefined, p.clip_seconds,...(p.monetizationPlatform ? [openingArgs[0],p.monetizationPlatform] as const : openingArgs));
    if (p.clip_seconds && (directed.shots.length !== group.length || directed.shots.some(shot=>shot.duration !== p.clip_seconds)))
      throw new Error("The director must return one planned shot per 10-second clip.");
    const selected = p.style === "mixed" && !p.expressive_narration
      ? mixedChapter(directed, recording?.seconds ?? directionTarget, p.animation_density ?? 20, independentMixed) : directed;
    const plan = independentMixed ? (p.expressive_narration ? cutDirectedChapter(selected) : selected) : p.camera_mode ? frameChainChapter(selected, previous?.direction, film.scenes![0], p.camera_mode, p.parallel_shots) : p.shot_style==="adaptive" ? performanceChapter(directed,previous) : p.shot_style === "cuts" ? cutDirectedChapter(directed) : anchorDirectedChapter(directed, previous);
    if (p.clip_seconds) plan.shots.forEach(shot=>{ shot.direction.single_opening = false; });
    validateDirectedChapter(plan, chapterSeconds, maxShots, previous, film.scenes);
    if (plan.shots.map(shot => shot.line).join(" ").replace(/\s+/g, " ").trim() !== line.replace(/\s+/g, " ").trim()) throw new Error("The director changed the narration. Saved script retained; no video submitted.");
    await s.install(p.chapter, plan);
    await persist({ ...p, chapter: p.chapter + 1, task: null });
    return;
  }
  if (p.phase === "frames") {
    if (p.style === "talking") {
      await s.film({ state:"draft", preparation:{ ...p, phase:"ready" },error:undefined });
      return;
    }
    if (p.expressive_narration) {
      const pending = recoverSceneVoice ? shots.find(shot => p.task === sceneVoiceTask(shot))
        : shots.find(shot => !shot.direction?.scene_audio);
      if (pending) {
        if (!s.narrate || !pending.direction) throw new Error("Scene narration is unavailable.");
        if (!pending.direction.scene_audio) {
          const path = `${film.owner_id}/narration-${film.id}-scene-${pending.id}.wav`;
          const emotion = normalizeNarrationEmotion(pending.direction.emotion ?? p.voice_emotion);
          if (!recoverSceneVoice) await persist({ ...p, task: sceneVoiceTask(pending) });
          const seconds = await s.narrate(pending.line, path, !!recoverSceneVoice, emotion, pending.duration, p.narrator_voice);
          await s.shot(pending.id, { direction: { ...pending.direction, emotion, scene_audio: { path, seconds } } });
        }
        await persist({ ...p, task: null });
        return;
      }
      // Commit measured timing before drawing or submitting any shot. Mixed-mode
      // cuts use this timeline for both animation selection and final assembly.
      for (const chapter of film.chapters) {
        const group = chapter.indices.map(index => shots.find(shot => shot.index === index)!);
        if (group.every(shot => shot.direction?.narration_frames)) continue;
        const frames = group.map(shot => Math.max(1, Math.round(shot.direction!.scene_audio!.seconds * NARRATION_FPS)));
        const measured = group.map(shot => ({ ...shot, direction: { ...shot.direction!, narration_frames: undefined } }));
        const directed = p.style === "mixed" ? mixedChapter({ scenes: [], shots: measured }, 0, p.animation_density ?? 20, true, frames).shots : measured;
        // Recomputing this from saved WAV durations is safe after interruption.
        for (let i = 0; i < group.length; i++) {
          await s.shot(group[i].id, { direction: { ...directed[i].direction, narration_frames: frames[i] } });
        }
        return;
      }
    }
    if (independentMixed) {
      if (!s.illustrate) throw new Error("Scene artwork generation is unavailable.");
      for (const shot of shots) {
        const scene = film.scenes?.find(scene => scene.id === shot.direction?.scene_id);
        if (!shot.direction || !scene) throw new Error("Scene direction is incomplete.");
        if (p.scene_narration && !shot.direction.scene_audio) {
          const track = film.narration.find(track => track.chapter === shot.chapter);
          const chapterShots = shots.filter(item => item.chapter === shot.chapter);
          if (!track || !s.narrationSegment || !shot.direction.narration_frames) throw new Error("The saved scene narration is missing.");
          const start = chapterShots.filter(item => item.index < shot.index).reduce((sum, item) => sum + (item.direction?.narration_frames ?? 0), 0) / NARRATION_FPS;
          const end = chapterShots.at(-1)?.id === shot.id ? track.seconds : start + shot.direction.narration_frames / NARRATION_FPS;
          const path = `${film.owner_id}/narration-${film.id}-scene-${shot.id}.wav`;
          const seconds = await s.narrationSegment(track.path, path, start, end);
          await s.shot(shot.id, { direction: { ...shot.direction, scene_audio: { path, seconds } } });
          return;
        }
        if (!shot.board_start_path) {
          const target = `${film.owner_id}/boards/${shot.id}-mixed-start.png`;
          if (!(await s.exists(target))) {
            const budget = reservePreparationCall(p.budget, "image");
            await persist({ ...p, budget, task: "opening frame " + shot.id });
            await s.illustrate(film.image_path ?? "", target, mixedScenePrompt(scene, shot, "start", p.image_prompt, p.image_style), shot.direction.still_motion ? "low" : "medium");
            await persist({ ...p, budget, task: null });
          }
          await s.shot(shot.id, { image_path: target, board_start_path: target });
          return;
        }
        if (!shot.direction.still_motion && !shot.direction.single_opening && !shot.board_end_path) {
          const target = await endingFrameTarget(film, shot, p);
          if (!(await s.exists(target))) {
            const budget = reservePreparationCall(p.budget, "image");
            await persist({ ...p, budget, task: "ending frame " + shot.id });
            await s.illustrate(shot.board_start_path, target, mixedScenePrompt(scene, shot, "end", p.image_prompt, p.image_style), "medium");
            await persist({ ...p, budget, task: null });
          }
          await s.shot(shot.id, { board_end_path: target });
          return;
        }
        assertPreparedShot(shot);
      }
      await s.film({ state: "draft", preparation: { ...p, phase: "ready" }, error: undefined });
      return;
    }
    if (p.spatial_version === 1) return prepareSpatialBoards(s, film, shots, p);
    if (p.camera_mode) {
      const scene = film.scenes?.[0];
      if (!scene || !s.frameDigest) throw new Error("Chained frame preparation is unavailable.");
      for (const [index, shot] of shots.entries()) {
        const direction = shot.direction;
        const chain = direction?.chain;
        if (!direction || !chain) throw new Error("This shot is missing its frame-chain direction.");
        const previous = shots[index - 1];
        const source = index === 0 ? film.image_path : previous?.board_end_path ?? previous?.board_start_path;
        if (!source) throw new Error("Prepare the previous ending frame first.");
        const freshOpening = p.parallel_shots && shot.transition === "cut" && (index > 0 || direction.still_motion);
        const start = freshOpening ? `${film.owner_id}/boards/${shot.id}-opening-${await openingTag(source)}.png` : source;
        if (shot.board_end_path) {
          if (shot.board_start_path !== start) throw new Error("The prepared boundary no longer matches the preceding shot.");
          assertPreparedShot(shot);
          continue;
        }
        if (shot.board_start_path !== start) {
          if (freshOpening && !(await s.exists(start))) {
            const budget = reservePreparationCall(p.budget, "image");
            await persist({ ...p, budget, task: "opening frame " + shot.id });
            await draw(source, start, sceneFramePrompt(scene, direction, "start") +
              "\nNew editorial camera angle. Preserve the previous body pose and the established world positions and holders: " +
              JSON.stringify(chain.start) + (direction.still_motion ? "\nDepict this beat as one clear illustration while the audience hears: " + shot.line : ""));
            await persist({ ...p, budget, task: null });
          }
          await s.shot(shot.id, { image_path: start, board_start_path: start });
          return;
        }
        if (direction.still_motion) continue;
        const target = await endingFrameTarget(film, shot, p);
        if (!(await s.exists(target))) {
          let region: EditRegion | undefined;
          if (chain.camera_mode === "static") {
            if (p.located_ending?.target === target) region = p.located_ending.region ?? undefined;
            else {
              const located = await endingRegion(shot, p);
              await persist({ ...p, budget: located.budget, located_ending: { target, region: located.region }, task: null });
              return;
            }
          }
          const budget = reservePreparationCall(p.budget, "image");
          await persist({ ...p, budget, task: "ending frame " + shot.id });
          await draw(start, target, chainedFramePrompt(scene, shot), region);
          await persist({ ...p, budget, located_ending: undefined, task: null });
          return;
        }
        const [startHash, endHash] = await Promise.all([s.frameDigest(start), s.frameDigest(target)]);
        if (startHash === endHash) throw new Error(`Shot ${index + 1} ending duplicates its opening. Edit the movement brief and prepare a new draft.`);
        await s.shot(shot.id, { board_end_path: target, direction: { ...direction, chain: {
          ...chain, boards: { start_sha256: startHash, end_sha256: endHash },
        } } });
        return;
      }
      await s.film({ state: p.authorized ? "running" : "draft", preparation: { ...p, edits, phase: "ready" }, error: undefined });
      return;
    }
    for (const scene of economy ? [] : film.scenes ?? []) {
      if (!scene.reference_path) throw new Error("The location has no canonical reference path.");
      if (!(await s.exists(scene.reference_path))) {
        const budget = reservePreparationCall(p.budget, "image");
        await persist({ ...p, budget, task: "scene reference " + scene.id });
        await draw(film.image_path ?? "", scene.reference_path, "Establish this ONE scene and its cast in a single reference view. " + JSON.stringify(scene));
        await persist({ ...p, budget, task: null });
        return;
      }
    }
    for (const shot of shots) {
      if (!shot.direction) throw new Error("Shot direction is incomplete.");
      const scene = film.scenes?.find(scene => scene.id === shot.direction?.scene_id);
      if (!scene) throw new Error("Scene reference is missing.");
      const previous = shots.find(item => item.index === shot.index - 1);
      if (!shot.board_start_path) {
        const shared = shot.transition === "continue" && shot.direction.continuity === "shared";
        if (shared && !previous?.board_end_path) throw new Error("The shared ending frame must be saved first.");
        const target = shared ? previous?.board_end_path : shot.index === 0 ? film.image_path : `${film.owner_id}/boards/${shot.id}-auto-start-${shot.correction_attempts ?? 0}-r${p.frame_revision ?? 0}.png`;
        if (!target) throw new Error("Upload a character reference first.");
        if (!shared && shot.index !== 0 && !(await s.exists(target))) {
          const budget = reservePreparationCall(p.budget, "image");
          await persist({ ...p, budget, task: "opening frame " + shot.id });
          await draw(economy ? film.image_path ?? "" : scene.reference_path ?? film.image_path ?? "", target, sceneFramePrompt(scene, shot.direction, "start") +
            (p.narrated && previous?.direction?.scene_id === scene.id
              ? "\nLast established positions and prop ownership: " + previous.direction.end_state +
                ". Preserve these facts in the new camera view unless a staged action explains a change." : ""));
          await persist({ ...p, budget, task: null });
        }
        await s.shot(shot.id, { image_path: target, board_start_path: target });
        return;
      }
      if (!singleOpening(shot) && !shot.board_end_path) {
        const target = await endingFrameTarget(film, shot, p);
        if (!(await s.exists(target))) {
          let region = shot.direction.edit_region;
          if (p.located_ending?.target === target) {
            region = validRegion(p.located_ending.region) ? p.located_ending.region : undefined;
          } else if (!tightRegion(region)) {
            const located = await endingRegion(shot, p);
            await persist({ ...p, budget: located.budget, located_ending: { target, region: located.region }, task: null });
            return;
          }
          const budget = reservePreparationCall(p.budget, "image");
          await persist({ ...p, budget, task: "ending frame " + shot.id });
          await draw(shot.board_start_path, target, sceneFramePrompt(scene, shot.direction, "end"), region);
          await persist({ ...p, budget, located_ending: undefined, task: null });
        }
        await s.shot(shot.id, { board_end_path: target });
        return;
      }
    }
    for (const shot of shots) assertPreparedShot(shot);
    await s.film({ state: p.authorized ? "running" : "draft", preparation: { ...p, edits, phase: "ready" }, error: undefined });
  }
}
