import { openingDirection, type HookCandidate } from "./hookIntelligence.ts";
// Visual Director: turns finished narration into a continuity plan of picture guides.
// Plan validation and generation routing are testable without paid calls.
import { stickPictureDirection, type StickFigures } from "./stickFigures.ts";

export type GenerationMode = "new_canvas" | "edit_previous";
/** narration: silent clips under a voiceover; in_video: the video model makes all sound; mixed: both. */
export type StoryAudioMode = "narration" | "in_video" | "mixed";
export type ShotGuide = {
  shot_index: number;
  narration_line: string;
  location_id: string;
  generation_mode: GenerationMode;
  source_shot_index: number | null;
  camera: { framing: "wide" | "medium" | "medium_close_up" | "close_up"; angle: "eye_level" | "low_angle" | "high_angle" | "over_the_shoulder"; camera_motion: "static" | "slow_push_in" | "pan_left" | "pan_right" | "tilt" };
  locked_invariants: string[];
  delta_action: { subject_pose_change: string; relative_distance: string; prop_states: string[] };
  motion_direction: string;
  needs_motion: boolean;
  image_prompt: string;
  /** What is heard while the clip ending on this keyframe plays; absent on plans made before audio planning. */
  sound_cue?: string;
  /** Where every tracked thing is in this keyframe; absent on plans made before object tracking. */
  object_ledger?: ObjectLedger;
  cast_ids?: string[];
};
export type PlacedObject = { object: string; position: string };
export type MovedObject = { object: string; from: string; to: string; path: string };
/** stationary: things in the same place as the previous keyframe; moving: things that changed place since it. */
export type ObjectLedger = { stationary: PlacedObject[]; moving: MovedObject[] };
export type VisualDirectorPlan = { title: string; visual_style: string; audio_mode?: StoryAudioMode; opening_only?: true; paired_10s?: true; stick_figures?: StickFigures; shots: ShotGuide[] };
export const PLAN_BATCH_BEATS = 12;
export const MAX_PLANNED_CLIPS = 2000;
export type PlanBatchContext = {
  title: string;
  batch_index: number;
  batch_count: number;
  last_location_id: string;
  last_narration_line: string;
  last_image_prompt: string;
  last_object_ledger?: ObjectLedger;
};

/** Splits narration beats into sequential planning batches so long films never time out. */
export function splitPlanBeats(beats: string[], batchSize = PLAN_BATCH_BEATS): string[][] {
  const size = Math.max(1, Math.floor(batchSize));
  const batches: string[][] = [];
  for (let i = 0; i < beats.length; i += size) batches.push(beats.slice(i, i + size));
  return batches;
}

/** Summarizes the end of a completed batch so the next batch keeps visual and story continuity. */
export function planBatchContext(plan: VisualDirectorPlan, batchIndex: number, batchCount: number): PlanBatchContext {
  const last = plan.shots[plan.shots.length - 1];
  return {
    title: plan.title,
    batch_index: batchIndex,
    batch_count: batchCount,
    last_location_id: last?.location_id ?? "",
    last_narration_line: last?.narration_line ?? "",
    last_image_prompt: (last?.image_prompt ?? "").slice(0, 600),
    ...(last?.object_ledger ? { last_object_ledger: last.object_ledger } : {}),
  };
}

/** Combines sequentially planned batches into one renumbered, continuity-tracked VisualDirectorPlan. */
export function mergeVisualPlanBatches(batches: VisualDirectorPlan[]): VisualDirectorPlan {
  if (!batches.length) throw new Error("At least one planned batch is required.");
  const first = batches[0];
  const combined: ShotGuide[] = [];
  for (const [bIndex, batch] of batches.entries()) {
    for (const [sIndex, rawShot] of batch.shots.entries()) {
      const prev = combined[combined.length - 1];
      const isBatchStart = bIndex > 0 && sIndex === 0;
      let motion = rawShot.motion_direction;
      if (isBatchStart && rawShot.generation_mode === "new_canvas" && prev && rawShot.location_id === prev.location_id && !/time|reverse|angle/i.test(motion)) {
        motion = `New angle cut. ${motion}`.trim();
      }
      const shotIndex = combined.length + 1;
      combined.push({
        ...rawShot,
        shot_index: shotIndex,
        generation_mode: isBatchStart ? "new_canvas" : rawShot.generation_mode,
        source_shot_index: isBatchStart || rawShot.generation_mode === "new_canvas" ? null : shotIndex - 1,
        motion_direction: motion,
      });
    }
  }
  return trackObjects({ ...first, shots: combined });
}

export function visualDirectorSystem(openingOnly = false, hook?: HookCandidate, format = "character") {
  return `You are an expert film director and visual continuity supervisor.
Translate finished narration into a sequence of picture guides. ${openingOnly ? "Each guide is the opening image of its own 10-second silent clip." : "Each guide is one keyframe image; the video model animates the motion between consecutive keyframes."}

${hook ? "Shot 1 uses the locked opening. Begin image_prompt with its exact frame description, then carry out meaningful action from the first second. Set needs_motion true and describe the timed change in motion_direction. " + openingDirection(hook,format) : ""}
Think like a storyboard artist before writing anything:
${openingOnly ? "- Plan one achievable motion per 10-second clip." : "- Break every physical action into its natural stages (approach, arrive, reach, sit, write, rise, close). An action that takes motion must never be represented by a single static picture: give it a keyframe where it starts and where it ends."}
- Track exact relative distances to room landmarks and the camera (for example "two paces from the table, left of frame") and keep them consistent.
- Track every prop state (closed, open, written in, held in right hand) from shot to shot.

Continuity rules:
1. SPATIAL PERMANENCE: when a shot stays in the same location as the previous shot, use generation_mode "edit_previous" with source_shot_index set to the previous shot. Only use "new_canvas" for the first shot, a different location, a large time jump, or a reverse angle showing unseen background.
2. DELTA-FIRST: for edit_previous, image_prompt must begin "Edit this exact image." then name what stays identical (room, camera, lighting, art style, furniture, character face, hair and clothing) and then state only what changes (pose, position, prop states).
3. For new_canvas, image_prompt fully describes the location, lighting, character appearance and pose in the visual style.
${openingOnly ? "4. motion_direction describes movement starting from this guide's opening pose." : "4. motion_direction describes in physical real-world terms how the subject moves from the previous keyframe to this one."}
5. Every image is one borderless full-bleed frame from one camera at one instant. Never grids, panels, turnarounds, collages or text.
${openingOnly ? "6. Use one opening image per narration line. Plan a deliberate cut between clips. An edit_previous changes a previous opening into the next opening for continuity." : "6. TWO IMAGES PER SCENE: every scene (run of shots in one location) has at least two keyframes. The video model animates each clip from one keyframe (start) to the next keyframe in the same scene (end), so the next clip starts exactly where the last one ended. A new_canvas opens a scene and must be followed by at least one edit_previous shot."}
7. OBJECT LEDGER: for every shot fill object_ledger. Name each person, piece of furniture and prop the same way in every shot of a scene ("the man", "red book", "wooden table").
   - In a new_canvas shot, stationary lists every visible person, furniture piece and prop with its exact position in the room and in the frame ("red book: closed, centre of the table top, right of frame"); moving is empty.
   - In an edit_previous shot, moving lists ONLY what is in a different place than in the previous keyframe: where it was (from), where it is now (to) and the physical route between (path), for example the man from "doorway, left of frame" to "seated at the table, centre" via "walks four paces across the rug and sits". A prop carried, lifted, opened or put down is moving. stationary lists everything else, each at exactly the position it had before.
   - Nothing may appear, vanish or change place unless it is in moving. The image_prompt must agree with the ledger.
${openingOnly ? "8. Copy each supplied line exactly, once and in order." : "8. Every narration line is covered by at least one shot, in order. Copy each line exactly into narration_line; a line may span several shots."}`;
}

export const VISUAL_DIRECTOR_SYSTEM = visualDirectorSystem();

/** Tells the planner how the film will be heard, so blocking, framing and sound cues suit the chosen audio. */
export function audioDirection(mode: StoryAudioMode) {
  if (mode === "in_video") return `Audio: IN-VIDEO SOUND ONLY. There is no narrator; the video model creates all sound inside each clip. Treat the narration lines as the story's spoken words and events. When a line is speech, the character says it on screen: frame the speaker so the face and mouth are clearly visible and keep the speaker the same from start to end keyframe. For every shot write sound_cue: who speaks and the exact words in quotes (taken from the line, short enough for one five-second clip), plus the physical sounds of the action (footsteps, chair scrape, pages, door) and the room's ambience. Plan actions that make their sound visibly on screen.`;
  if (mode === "mixed") return `Audio: NARRATION PLUS IN-VIDEO SOUND. A narrator reads every narration line over the film, and the video model also creates sound inside each clip, played quietly beneath the narrator. Characters must not speak or move their lips as if talking, so nothing competes with the narrator. For every shot write sound_cue: only the physical sounds of the action (footsteps, chair scrape, pen on paper, book closing) and the room's ambience, ending with "No speech." Plan actions that make their sound visibly on screen.`;
  return `Audio: NARRATION ONLY. A narrator reads every narration line over silent clips. Characters do not speak or move their lips as if talking; pace the visible action to the narrator's sentences. Set sound_cue to an empty string for every shot.`;
}

const str = { type: "string" };
export function visualDirectorSchema(castIds: string[] = [], openingOnly = false) {
  return {
    type: "object", additionalProperties: false, required: ["title", "visual_style", "shots"],
    properties: {
      title: str, visual_style: str,
      shots: { type: "array", minItems: 1, maxItems: openingOnly ? 96 : 48, items: shotWire(castIds) },
    },
  };
}

function shotWire(castIds: string[]) {
  return {
      type: "object", additionalProperties: false,
      required: ["shot_index","narration_line","location_id","generation_mode","source_shot_index","camera","locked_invariants","delta_action","motion_direction","needs_motion","image_prompt","sound_cue","object_ledger", ...(castIds.length ? ["cast_ids"] : [])],
      properties: {
        ...(castIds.length ? { cast_ids: { type: "array", items: { type: "string", enum: castIds } } } : {}),
        shot_index: { type: "integer" }, narration_line: str, location_id: str,
        generation_mode: { type: "string", enum: ["new_canvas", "edit_previous"] },
        source_shot_index: { type: ["integer", "null"] },
        camera: { type: "object", additionalProperties: false, required: ["framing","angle","camera_motion"], properties: {
          framing: { type: "string", enum: ["wide","medium","medium_close_up","close_up"] },
          angle: { type: "string", enum: ["eye_level","low_angle","high_angle","over_the_shoulder"] },
          camera_motion: { type: "string", enum: ["static","slow_push_in","pan_left","pan_right","tilt"] } } },
        locked_invariants: { type: "array", items: str },
        delta_action: { type: "object", additionalProperties: false, required: ["subject_pose_change","relative_distance","prop_states"], properties: {
          subject_pose_change: str, relative_distance: str, prop_states: { type: "array", items: str } } },
        motion_direction: str, needs_motion: { type: "boolean" }, image_prompt: str, sound_cue: str,
        object_ledger: { type: "object", additionalProperties: false, required: ["stationary", "moving"], properties: {
          stationary: { type: "array", items: { type: "object", additionalProperties: false, required: ["object", "position"], properties: { object: str, position: str } } },
          moving: { type: "array", items: { type: "object", additionalProperties: false, required: ["object", "from", "to", "path"], properties: { object: str, from: str, to: str, path: str } } } } },
      } };
}
/** Wire for the targeted repair: one end keyframe for each scene the planner left with a single image. */
export function endKeyframesSchema(castIds: string[] = []) {
  return {
    type: "object", additionalProperties: false, required: ["keyframes"],
    properties: { keyframes: { type: "array", items: { type: "object", additionalProperties: false, required: ["after_shot_index", "guide"],
      properties: { after_shot_index: { type: "integer" }, guide: shotWire(castIds) } } } },
  };
}

/** Shots that open a scene with no end keyframe after them. */
export function loneSceneShots(plan: VisualDirectorPlan) {
  return (plan?.shots ?? []).filter((s, i, all) => s.generation_mode === "new_canvas" && all[i + 1]?.generation_mode !== "edit_previous").map((s) => s.shot_index);
}

/** A cut needs its own outgoing keyframe. A continuation reuses its next opening. */
export function terminalSceneShots(plan: VisualDirectorPlan) {
  return plan.shots.filter((_, i) => plan.shots[i + 1]?.generation_mode !== "edit_previous").map(shot => shot.shot_index);
}

/** Inserts an end keyframe after each named scene opener and renumbers the chain; the scene facts come from the opener, not the model. */
export function insertEndKeyframes(plan: VisualDirectorPlan, ends: { after_shot_index: number; guide: ShotGuide }[], targets = loneSceneShots(plan)): VisualDirectorPlan {
  const lone = new Set(targets);
  const shots = plan.shots.flatMap((opener) => {
    const end = lone.has(opener.shot_index) ? ends.find((e) => e.after_shot_index === opener.shot_index)?.guide : undefined;
    if (!end) return [opener];
    const prompt = end.image_prompt?.trim() ?? "";
    return [opener, { ...end, generation_mode: "edit_previous" as const, location_id: opener.location_id, narration_line: opener.narration_line,
      locked_invariants: end.locked_invariants?.length ? end.locked_invariants : ["location", "camera", "lighting", "art style", "character appearance"],
      image_prompt: /^edit this exact image/i.test(prompt) ? prompt : `Edit this exact image. ${prompt}`,
      sound_cue: end.sound_cue?.trim() || opener.sound_cue || "" }];
  }).map((s, i) => ({ ...s, shot_index: i + 1, source_shot_index: s.generation_mode === "edit_previous" ? i : null }));
  return { ...plan, shots };
}

const objectKey = (name: string) => name.trim().toLowerCase().replace(/^(the|a|an)\s+/, "");

/** Carries each scene's object positions forward in code: anything the planner did not move stays where it last was, and a move starts where the object last was. */
export function trackObjects(plan: VisualDirectorPlan): VisualDirectorPlan {
  let known = new Map<string, PlacedObject>();
  const shots = plan.shots.map((s) => {
    if (!s.object_ledger) { known = new Map(); return s; }
    const clean = <T extends { object: string }>(list: T[] | undefined) => (list ?? []).filter((o) => o?.object?.trim());
    if (s.generation_mode === "new_canvas") {
      // A scene opener has no previous picture, so everything in it is a starting position.
      const stationary = [...clean(s.object_ledger.stationary), ...clean(s.object_ledger.moving).map((m) => ({ object: m.object, position: m.to }))];
      known = new Map(stationary.map((o) => [objectKey(o.object), o]));
      return { ...s, object_ledger: { stationary, moving: [] } };
    }
    const moving = clean(s.object_ledger.moving).map((m) => ({ ...m, from: known.get(objectKey(m.object))?.position ?? m.from }));
    const moved = new Set(moving.map((m) => objectKey(m.object)));
    const listed = clean(s.object_ledger.stationary).filter((o) => !moved.has(objectKey(o.object)));
    // The last known position wins over the planner's restatement, so a planted object cannot creep.
    const stationary = listed.map((o) => known.get(objectKey(o.object)) ?? o);
    const seen = new Set(stationary.map((o) => objectKey(o.object)));
    known.forEach((o, key) => { if (!moved.has(key) && !seen.has(key)) stationary.push(o); });
    stationary.forEach((o) => known.set(objectKey(o.object), o));
    moving.forEach((m) => known.set(objectKey(m.object), { object: m.object, position: m.to }));
    return { ...s, object_ledger: { stationary, moving } };
  });
  return { ...plan, shots };
}

/** The ledger as picture instructions: what must not move, and what moved from where to where. */
export function ledgerDirections(s: ShotGuide) {
  const l = s.object_ledger;
  if (!l) return "";
  const stay = l.stationary.map((o) => `${o.object} (${o.position})`).join("; ");
  if (s.generation_mode === "new_canvas") return stay ? ` Exact placement: ${stay}.` : "";
  const moves = l.moving.map((m) => `${m.object} moves from ${m.from} to ${m.to}`).join("; ");
  return `${moves ? ` Only these change place: ${moves}.` : " Nothing changes place."}${stay ? ` These stay exactly where they are, same size and position: ${stay}.` : ""} Nothing else appears, disappears or shifts.`;
}

/** Returns a list of continuity problems; empty means the plan is executable. */
export function validateVisualPlan(plan: VisualDirectorPlan, lines: string[], audioMode: StoryAudioMode = "narration", openingOnly = false, hook?: HookCandidate): string[] {
  const issues: string[] = [];
  const shots = plan?.shots ?? [];
  const cast = plan?.stick_figures?.cast ?? [];
  const castIds = new Set<string>(cast.map(person => person.id));
  if (!shots.length) return ["The plan has no shots."];
  if (hook && (!shots[0].image_prompt?.startsWith(hook.firstFrame) ||
      !shots[0].needs_motion || !shots[0].motion_direction?.trim() || /^(static|no motion|holds? still)[.!]?$/i.test(shots[0].motion_direction.trim()))) {
    issues.push("Shot 1 must carry the locked first frame and meaningful movement.");
  }
  shots.forEach((s, i) => {
    const n = i + 1;
    if (castIds.size && (!Array.isArray(s.cast_ids) || new Set(s.cast_ids).size !== s.cast_ids.length || s.cast_ids.some(id => !castIds.has(id)))) {
      issues.push(`Shot ${n} must list each visible saved character ID once, or use an empty cast_ids array.`);
    }
    if (s.shot_index !== n) issues.push(`Shot ${n} must have shot_index ${n}.`);
    if (!s.image_prompt?.trim()) issues.push(`Shot ${n} has no image prompt.`);
    if (s.generation_mode === "new_canvas") {
      if (s.source_shot_index !== null) issues.push(`Shot ${n} is a new canvas and must not name a source shot.`);
      return;
    }
    if (i === 0) { issues.push("Shot 1 must be a new canvas."); return; }
    if (s.source_shot_index !== n - 1) issues.push(`Shot ${n} must edit the shot directly before it (${n - 1}).`);
    if (s.location_id !== shots[i - 1].location_id) issues.push(`Shot ${n} edits a different location; use new_canvas.`);
    if (!/^edit this exact image/i.test(s.image_prompt.trim())) issues.push(`Shot ${n} edit prompt must begin "Edit this exact image."`);
    if (!s.locked_invariants.length) issues.push(`Shot ${n} edit must list what stays identical.`);
    if (audioMode !== "narration" && !s.sound_cue?.trim()) issues.push(`Shot ${n} needs a sound cue for its clip.`);
  });
  // Same location as the previous shot without an edit breaks spatial permanence.
  shots.slice(1).forEach((s, i) => {
    if (s.generation_mode === "new_canvas" && s.location_id === shots[i].location_id && !/time|reverse|angle/i.test(s.motion_direction))
      issues.push(`Shot ${i + 2} stays in ${s.location_id}; edit the previous image instead of drawing a new one.`);
  });
  // Older plans still use pairs to identify saved clip attempts.
  if (!openingOnly) shots.forEach((s, i) => {
    if (s.generation_mode === "new_canvas" && shots[i + 1]?.generation_mode !== "edit_previous")
      issues.push(`Shot ${i + 1} opens a scene with only one image; add an edit_previous end keyframe after it.`);
  });
  if (openingOnly && (shots.length !== lines.length || shots.some((shot,i) =>
    shot.narration_line?.trim().replace(/\s+/g, " ") !== lines[i] || !shot.motion_direction?.trim())))
    issues.push("Return exactly one opening and one motion direction per narration beat, in order.");
  let cursor = 0;
  const norm = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();
  for (const line of lines.map(norm).filter(Boolean)) {
    const at = shots.findIndex((s, i) => i >= cursor && norm(s.narration_line) === line);
    if (at < 0) { issues.push(`Narration line is not covered in order: "${line.slice(0, 80)}"`); continue; }
    cursor = at;
  }
  return issues;
}

/** Reapply the selected look and relevant character profiles for every drawing and revision. */
export function pictureStyle(plan: VisualDirectorPlan, shot?: ShotGuide) {
  return plan.stick_figures ? stickPictureDirection(plan.stick_figures, shot?.cast_ids) : plan.visual_style;
}

/** Decides how each keyframe is produced: a fresh generation or an edit of the previous image. */
export function executionSteps(plan: VisualDirectorPlan) {
  return plan.shots.map(s => {
    const style = pictureStyle(plan, s);
    return s.generation_mode === "edit_previous"
      ? { shot: s.shot_index, kind: "edit" as const, source: s.source_shot_index!, prompt: `${s.image_prompt}${ledgerDirections(s)} Preserve this exact visual style: ${style}.` }
      : { shot: s.shot_index, kind: "generate" as const, source: null, prompt: `${style}. ${s.image_prompt}${ledgerDirections(s)}` };
  });
}

/** Splits narration into sentence lines for the planner. */
export function narrationLines(text: string) {
  return text.split(/(?<=[.!?])\s+/).map((l) => l.trim()).filter(Boolean);
}

function clipMoves(s: ShotGuide) {
  const moves = (s.object_ledger?.moving ?? []).map((m) => `${m.object} goes from ${m.from} to ${m.to}: ${m.path}`).join("; ");
  return s.object_ledger ? `${moves ? ` Moving: ${moves}.` : ""} Everything else stays planted in place.` : "";
}

/** Clips to animate: each consecutive keyframe pair inside a scene, start = previous image, end = edited image. */
export function keyframeClips(plan: VisualDirectorPlan, silent = false) {
  if (plan.opening_only) return plan.shots.map(shot => ({
    start: shot.shot_index,
    end: shot.shot_index,
    prompt: [plan.stick_figures && stickPictureDirection(plan.stick_figures, shot.cast_ids),
      shot.motion_direction, "Camera " + shot.camera.camera_motion.replace(/_/g, " "),
      "Preserve the characters, location and props from the opening picture."].filter(Boolean).join(". ").slice(0,3900),
  }));
  // Sound cues reach the video model only when the clip keeps its own audio.
  const heard = !silent && !!plan.audio_mode && plan.audio_mode !== "narration";
  return plan.shots.slice(1).flatMap((end, i) => {
    if (end.generation_mode !== "edit_previous") return [];
    const start = plan.shots[i];
    const action = plan.paired_10s ? start.motion_direction : end.motion_direction;
    const motion = `${action}. Camera ${end.camera.camera_motion.replace(/_/g, " ")}. Keep the room, lighting and character identical.${clipMoves(end)}`;
    const sound = heard && end.sound_cue?.trim() ? ` Sound: ${end.sound_cue.trim()}` : "";
    if (!plan.stick_figures) return [{ start: i + 1, end: end.shot_index, prompt: (motion + sound).slice(0, 3900) }];
    const castIds = [...new Set([...(start.cast_ids ?? []), ...(end.cast_ids ?? [])])];
    const continuity = stickPictureDirection(plan.stick_figures, castIds);
    // Leave room for the planned action and dialogue even with a full cast.
    const audio = sound.slice(0, 600);
    const prompt = `${continuity} ${motion.slice(0, Math.max(0, 3899 - continuity.length - audio.length))}${audio}`;
    return [{ start: i + 1, end: end.shot_index, prompt }];
  });
}
