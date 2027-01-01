import type { MonetizationPlatform } from "./monetizationPlatforms.ts";
import type { RetentionPlan } from "./hookIntelligence.ts";
import type { MasterComponentSheet, SpatialDirection } from "./spatialChaining.ts";
import { assertSpatialBoundary, sharesSpatialKeyframe } from "./spatialBoundary.ts";
import type { NarrationEmotion } from "./narrationEmotion.ts";
import type { CameraMode, FrameChain } from "./characterFrameChain.ts";
import type { FilmStyle, StillMotion } from "./characterCreative.ts";
import type { Shot } from "./filmEngine.ts";
import type { Assembly } from "./filmWorkflow.ts";
import type { ContinuityTransition } from "./continuityTransition.ts";
import { oneFrameReminder } from "./videoFrameComposition.ts";

export type SceneRecord = {
  id: string; layout: string; materials: string; lighting: string;
  cast: { id: string; appearance: string; position: string; facing: string }[];
  props: { id: string; position: string; owner: string; hand: string }[];
  landmarks: { id: string; position: string }[];
  reference_path?: string;
};
export type EventDirection = {
  scene_id: string; camera: string; start_pose: string; end_pose: string;
  chain?: FrameChain;
  spatial?: SpatialDirection;
  still_motion?: StillMotion;
  emotion?: NarrationEmotion;
  narration_frames?: number;
  scene_audio?: { path: string; seconds: number };
  scene_render?: Assembly;
  animation_priority?: number;
  single_opening?: boolean;
  boundary_note?: string;
  continuity_fallback?: true;
  edit_region?: FrameCheck["edit_region"];
  movements: string[]; motion_prompt: string;
  start_state: string; end_state: string;
  continuity: "shared" | "extracted" | "independent";
};
export type FrameCheck = {
  identity: boolean; pose: boolean; camera: boolean; lighting: boolean;
  landmarks: boolean; props: boolean; feasible: boolean;
  issues: string[]; correction: string; offending_frame: "start" | "end";
  edit_region?: { x: number; y: number; width: number; height: number } | null;
};
export type FrameEditReceipt = { source: string; target: string; model: string; quality: string; prompt: string; edit_region: FrameCheck["edit_region"]; source_sha256: string; provider_request_id: string | null; status: number };
export type Preparation = {
  monetizationPlatform?: MonetizationPlatform;
  hook_retention?: RetentionPlan; hook_chapter_anchors?: string[];
  clip_seconds?: 10;
  image_style?: import("./characterImageStyles.ts").CharacterImageStyleId;
  requested_seconds?: number;
  auto_adjusted_seconds?: number;
  spatial_version?: 1;
  spatial_review_version?: number;
  continuity_transition?: ContinuityTransition;
  master_components?: MasterComponentSheet;
  master_path?: string;
  spatial_boards?: Record<string, string>;
  spatial_revisions?: Record<string, { path: string; correction: string }>;
  spatial_rejections?: Record<string, string>;
  schedule?: "speed" | "quality";
  maxParallelShots?: number;
  sectionCount?: number;
  activeTasks?: string[];
  boardsStartedAt?: number;
  assemblyStartedAt?: number;
   scene_narration?: boolean; expressive_narration?: boolean; voice_emotion?: NarrationEmotion; narrator_voice?: string; style?: FilmStyle; animation_density?: number; asset_paths?: string[]; image_prompt?: string; auto_reference?: boolean; parallel_shots?: true; camera_mode?: CameraMode; narrated?: boolean; image_policy?: "economy" | "paired" | "independent"; shot_style?: "cuts" | "adaptive"; phase: "script" | "scene" | "direction" | "frames" | "review" | "replan" | "ready"; chapter: number; authorized: boolean; topic?: string; prompt?: string; budget: PreparationBudget; task?: string | null; recovery_shot?: string; frame_revision?: number; located_ending?: { target: string; region: FrameCheck["edit_region"] }; edits?: FrameEditReceipt[]; replans?: Record<string, number>; evidence?: { shot_id: string; start: string; end: string; attempt: number; check: FrameCheck }[] };
export type DirectedEvent = { line: string; purpose: string; visual: string; action: string; transition: "cut" | "continue"; duration: number; direction: EventDirection };
export type DirectedChapter = { scenes: SceneRecord[]; shots: DirectedEvent[] };
// New explainers use independent single-image clips; existing paired drafts stay paired.
export function cutDirectedChapter(plan: DirectedChapter): DirectedChapter {
  return { ...plan, shots: plan.shots.map(event => ({ ...event, transition: "cut", direction: { ...event.direction, continuity: "independent", edit_region: null } })) };
}
export function performanceChapter(plan:DirectedChapter, previous?:Shot): DirectedChapter {
  let prior=previous?.direction;
  const shots=plan.shots.map((event): DirectedEvent => {
    const d=event.direction;
    const continues=event.transition==="continue" && d.continuity==="extracted" &&
      prior?.scene_id===d.scene_id && prior.camera===d.camera;
    const direction:EventDirection={...d, single_opening:true, edit_region:null,
      continuity:continues?"extracted":"independent"};
    if(continues && prior){
      direction.start_pose=prior.end_pose;
      direction.start_state=prior.end_state;
    }
    prior=direction;
    return {...event,transition:continues?"continue":"cut",direction};
  });
  return {...plan,shots};
}
export function singleOpening(shot:Pick<Shot,"direction"|"transition">) {
  return !shot.direction?.chain && (shot.direction?.single_opening ?? independentShot(shot));
}
export function independentShot(shot: Pick<Shot, "direction" | "transition">) {
  return shot.transition === "cut" && shot.direction?.continuity === "independent";
}
export function anchorDirectedChapter(plan: DirectedChapter, previous?: Shot): DirectedChapter {
  let prior = previous?.direction;
  return { ...plan, shots: plan.shots.map(event => {
    const direction = { ...event.direction };
    let transition = event.transition;
    if (transition === "continue" && direction.continuity === "shared") {
      if (!prior || prior.scene_id !== direction.scene_id || prior.camera !== direction.camera) transition = "cut";
      else { direction.start_pose = prior.end_pose; direction.start_state = prior.end_state; }
    }
    prior = direction;
    return { ...event, transition, direction };
  }) };
}
export function validateDirectedChapter(plan: DirectedChapter, _targetSeconds: number, maxClips: number, previous?: Shot, knownScenes: SceneRecord[] = []) {
  if (!plan.shots.length || plan.shots.length > maxClips) throw new Error("The director must stay within the clip allowance.");
  const sceneIds = new Set([...knownScenes, ...plan.scenes].map(s => s.id));
  let prior = previous;
  for (const [index, event] of plan.shots.entries()) {
    if (!sceneIds.has(event.direction.scene_id) || event.duration < 2 || event.duration > 10 || !Number.isInteger(event.duration) || event.direction.movements.length < 1 || event.direction.movements.length > 5) throw new Error("The director returned an overloaded action or unknown scene.");
    if (event.direction.continuity === "independent" && event.transition !== "cut") throw new Error("Independent explainer shots require a cut.");
    if (event.transition === "continue" && event.direction.continuity === "shared" && (!prior?.direction || event.direction.start_pose !== prior.direction.end_pose || event.direction.start_state !== prior.direction.end_state || event.direction.camera !== (prior.direction.chain?.camera_end ?? prior.direction.camera) || event.direction.scene_id !== prior.direction.scene_id)) throw new Error("A camera or scene-state change requires a cut between clips.");
    if (event.direction.spatial && event.transition === "continue") {
      if (!prior?.direction?.spatial || event.direction.continuity !== "shared") throw new Error("Missing spatial predecessor.");
      assertSpatialBoundary(prior.direction.spatial.end_coordinates, event.direction.spatial.start_coordinates);
    }
    prior = { ...event, id: "planned-" + index, request_id: "", index, chapter: 0, state: "pending", image_path: "" };
  }
}
export type PreparationBudget = {
  max_video_clips: number; max_image_calls: number; image_calls: number;
  max_check_calls: number; check_calls: number;
};
export function automaticBudget(seconds: number, policy?: Preparation["image_policy"]): PreparationBudget {
  const clips = Math.ceil(seconds / (policy ? 10 : 5));
  if (policy === "independent") return { max_video_clips: clips, max_image_calls: clips*2, image_calls:0, max_check_calls:clips+1,check_calls:0 };
  if (policy === "paired") return { max_video_clips: clips, max_image_calls: clips*2-1, image_calls:0, max_check_calls:clips+1,check_calls:0 };
  if (policy === "economy") return { max_video_clips: clips, max_image_calls: Math.max(0, clips - 1), image_calls: 0, max_check_calls: clips + 1, check_calls: 0 };
  return { max_video_clips: clips, max_image_calls: clips * 3 + 2, image_calls: 0, max_check_calls: clips * 3, check_calls: 0 };
}
// Output-image estimate only: image-reference inputs are billed separately by OpenAI.
export function openingImageEstimate(seconds: number) {
  return automaticBudget(seconds, "economy").max_image_calls * 0.05;
}
export function reservePreparationCall(budget: PreparationBudget, kind: "image" | "check"): PreparationBudget {
  const key = kind === "image" ? "image_calls" : "check_calls";
  const max = kind === "image" ? budget.max_image_calls : budget.max_check_calls;
  if (budget[key] >= max) throw new Error("The displayed preparation allowance is exhausted. Saved frames are retained.");
  return { ...budget, [key]: budget[key] + 1 };
}
export function checkPassed(check?: FrameCheck | null) {
  return Boolean(check && [check.identity, check.pose, check.camera, check.lighting, check.landmarks, check.props, check.feasible].every(value => value === true) && check.issues.length === 0);
}
export function sharesBoundary(shot: Shot, previous?: Shot) {
  if (shot.direction?.spatial && shot.transition === "continue") {
    if (!previous?.direction?.spatial || previous.direction.chain?.boards?.end_sha256 !== shot.direction.chain?.boards?.start_sha256) return false;
    assertSpatialBoundary(previous.direction.spatial.end_coordinates, shot.direction.spatial.start_coordinates);
  }
  return Boolean(shot.direction?.continuity === "shared" && shot.transition === "continue" && previous?.board_end_path &&
    shot.board_start_path === previous.board_end_path && shot.direction.scene_id === previous.direction?.scene_id &&
    shot.direction.camera === (previous.direction?.chain?.camera_end ?? previous.direction?.camera) && shot.direction.start_state === previous.direction?.end_state &&
    shot.direction.start_pose === previous.direction?.end_pose);
}
export function requiresExtraction(shot: Shot) {
  return shot.transition === "continue" && shot.direction?.continuity !== "shared";
}
// Historical review work is never retried. Other interrupted provider calls still need reconciliation.
export function retiredReviewPhase(preparation: Preparation) {
  return preparation.phase === "review" || preparation.phase === "replan";
}
export function hasPreparedFrames(shot: Shot) {
  return Boolean(shot.board_start_path && (shot.direction?.still_motion || singleOpening(shot) || shot.board_end_path));
}
export function assertPreparedShot(shot: Shot) {
  if (!shot.direction) throw new Error("Shot direction is incomplete.");
  if (shot.direction.continuity === "independent" && !independentShot(shot)) throw new Error("Independent explainer shots require a cut.");
  if (shot.direction.spatial && (!shot.direction.chain || !checkPassed(shot.frame_check) ||
      shot.direction.spatial.continuity !== (shot.transition === "continue" ? "chained_rhyme" : "independent") ||
      shot.direction.spatial.kinematic_movements.length > 5))
    throw new Error("Spatial shot needs validated direction and reviewed keyframes.");
  if (shot.direction.chain && !shot.direction.still_motion && ((!shot.direction.spatial && shot.duration > 5) || !shot.direction.chain.boards ||
      (!sharesSpatialKeyframe(shot.direction) && (shot.board_start_path === shot.board_end_path ||
      shot.direction.chain.boards.start_sha256 === shot.direction.chain.boards.end_sha256)))) {
    throw new Error(shot.direction.spatial ? "Spatial shots require two distinct reviewed images." : "A chained clip requires a distinct opening and ending and a 2–5 second duration.");
  }
  if (!hasPreparedFrames(shot)) throw new Error("Required storyboard frames are missing.");
  const count = shot.direction.movements?.length ?? 0;
  if (count < 1 || count > 5 || !Number.isInteger(shot.duration) || shot.duration < 2 || shot.duration > 10) throw new Error("Split the action into achievable 2–10 second shots.");
}
export function sceneFramePrompt(scene: SceneRecord, direction: EventDirection, side: "start" | "end") {
  return `${JSON.stringify(scene)}\nOne clean illustration of a single room seen from one camera at one instant. No generated lettering, figures as text, labels or floating numerals. Preserve visible cast and props consistent with their last established positions. World coordinates are authoritative, not screen-left/right. Camera: ${direction.camera}. ${side === "start" ? direction.start_state : direction.end_state}. Show ONLY the ${side === "start" ? direction.start_pose : direction.end_pose}. ${side === "end" ? "Edit this attached opening frame as the ending of the SAME take. Only the directed character/prop movement changes; lock lens, scale, camera, landmarks, lighting, clothes and background geometry." : "Place the camera using the fixed world-space landmarks. This is one opening composition, not an action sequence."}\n${oneFrameReminder}`;
}
