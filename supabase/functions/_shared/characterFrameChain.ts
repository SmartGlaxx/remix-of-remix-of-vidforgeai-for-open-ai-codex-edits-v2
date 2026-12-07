import type { DirectedChapter, EventDirection, PreparationBudget, SceneRecord } from "./automaticDirection.ts";
import { planCharacterFilm } from "./characterFilmPlan.ts";
import type { Shot } from "./filmEngine.ts";

export type CameraMode = "automatic" | "static" | "moving";
export type FrameState = Record<string, { position: string; holder: string; visibility: "visible" | "occluded" | "offscreen" }>;
export type FrameChain = {
  camera_mode: Exclude<CameraMode, "automatic">;
  camera_end: string;
  start: FrameState;
  end: FrameState;
  changes: Record<string, string>;
  boards?: { start_sha256: string; end_sha256: string };
  first_frame?: { path: string; sha256: string; predecessor_id?: string };
  last_frame?: { path: string; sha256: string };
  extraction_job_id?: string;
};

export function frameChainBudget(seconds: number, parallel = false): PreparationBudget {
  // Each chapter gets enough 5-second clips to cover its target, plus room
  // to split a longer action. Each clip gets an ending and one mask lookup; a cut may need a new opening.
  const clips = planCharacterFilm(seconds, true).chapters.reduce((sum, chapter) =>
    sum + Math.ceil(chapter.shots.reduce((total, shot) => total + shot.duration, 0) / 3), 0);
  return { max_video_clips: clips, max_image_calls: parallel ? 2 * clips - 1 : clips, max_check_calls: clips + 1, image_calls: 0, check_calls: 0 };
}

export function frameChainChapter(plan: DirectedChapter, previous: EventDirection | undefined, scene: SceneRecord, mode: CameraMode, parallel = false): DirectedChapter {
  let prior = previous;
  const ids = [...new Set([...scene.cast, ...scene.props].map(entity => entity.id))].sort();
  if (plan.scenes.length) throw new Error("Use the observed reference location for these shots.");
  if (ids.length !== scene.cast.length + scene.props.length) throw new Error("The reference has duplicate cast or prop IDs.");
  const equal = (a: FrameState[string], b: FrameState[string]) =>
    a.position === b.position && a.holder === b.holder && a.visibility === b.visibility;
  const shots = plan.shots.map((event, i) => {
    const direction = { ...event.direction };
    const chain = direction.chain && { ...direction.chain, end: { ...direction.chain.end } };
    if (!chain) throw new Error(`Shot ${i + 1}: include frame-chain camera, start state, end state, and changes.`);
    if (direction.scene_id !== scene.id) throw new Error(`Shot ${i + 1}: use the reference scene ${JSON.stringify(scene.id)} instead of ${JSON.stringify(direction.scene_id)}.`);
    if (event.duration < 2 || event.duration > 5) throw new Error(`Shot ${i + 1}: use a 2–5 second action; received ${event.duration} seconds.`);
    if (mode !== "automatic" && chain.camera_mode !== mode) throw new Error(`Shot ${i + 1}: use the selected ${JSON.stringify(mode)} camera mode instead of ${JSON.stringify(chain.camera_mode)}.`);
    const continues = Boolean(prior?.chain && (!parallel || event.transition === "continue"));
    // A second consecutive extraction would extend the render dependency. It can still
    // use the preceding planned ending with the same camera, pose, and world state.
    const extract = !parallel || (direction.continuity === "extracted" && prior?.continuity !== "extracted");
    const continuity = !continues ? "independent" : extract ? "extracted" : "shared";
    let start = continues ? prior!.chain!.end : chain.start;
    if (!continues && prior?.chain) {
      // A new view can change which objects are visible. A cut can't move them or transfer ownership.
      const priorEnd = prior.chain.end;
      start = Object.fromEntries(Object.entries(start).map(([id, state]) => [id,
        priorEnd[id] ? { ...priorEnd[id], visibility: state.visibility } : state]));
      direction.start_pose = prior.end_pose;
      direction.start_state = prior.end_state;
    }
    if ([start, chain.end].some(state => Object.keys(state).length !== ids.length || ids.some(id => !Object.prototype.hasOwnProperty.call(state, id)))) {
      throw new Error(`Shot ${i + 1}: every cast member and prop must stay in the scene record, including off-camera items.`);
    }
    for (const id of ids) {
      // A declared hold inherits the effective opening, including corrections at a chapter boundary.
      if (prior?.chain && chain.start[id] && !Object.prototype.hasOwnProperty.call(chain.changes, id) && equal(chain.start[id], chain.end[id]))
        chain.end[id] = start[id];
      if (!equal(start[id], chain.end[id]) && !Object.prototype.hasOwnProperty.call(chain.changes, id))
        throw new Error(`Shot ${i + 1}: explain what changes for ${id}.`);
    }
    if (Object.keys(chain.changes).some(id => !ids.includes(id))) throw new Error(`Shot ${i + 1}: use only established cast and prop IDs.`);
    if (continues && prior?.chain) {
      direction.start_pose = prior.end_pose;
      direction.start_state = prior.end_state;
      direction.camera = prior.chain.camera_end;
    }
    if (chain.camera_mode === "static") chain.camera_end = direction.camera;
    if (chain.camera_mode === "moving" && chain.camera_end === direction.camera &&
      !ids.some(id => start[id].position !== chain.end[id].position)) {
      throw new Error(`Shot ${i + 1}: movement mode needs a different camera position or a visible change in subject position.`);
    }
    if (direction.start_pose === direction.end_pose && direction.start_state === direction.end_state &&
      direction.camera === chain.camera_end && ids.every(id => equal(start[id], chain.end[id]))) {
      throw new Error(`Shot ${i + 1}: show a distinct pose, expression, prop state, or composition at the end.`);
    }
    direction.chain = { ...chain, start };
    direction.single_opening = false;
    direction.continuity = continuity;
    const transition = continues ? "continue" as const : "cut" as const;
    prior = direction;
    return { ...event, transition, direction };
  });
  return { ...plan, shots };
}

export function chainedFramePrompt(scene: SceneRecord, shot: Shot) {
  const direction = shot.direction!;
  const chain = direction.chain!;
  return `Draw one still at the end of this action: ${shot.action}. This beat illustrates: ${shot.purpose}.
Use the existing artwork as the exact opening of the same take. Render only the new ending pose: ${direction.end_pose}.
${direction.end_state}
Final camera: ${chain.camera_end}. ${chain.camera_mode === "static" ? "Hold camera, framing, scale and background fixed." : "Recompose from the new camera or subject position with the same room geometry and light."}
Fixed scene: ${JSON.stringify(scene)}.
Visible change: ${JSON.stringify(chain.changes)}. Final cast and prop state: ${JSON.stringify(chain.end)}.
Keep every visible character's identity, wardrobe and relative position. A prop changes hands only during its specified handoff. Hidden objects still exist in the room. No added people, duplicate props, lettering or numbers.`;
}
