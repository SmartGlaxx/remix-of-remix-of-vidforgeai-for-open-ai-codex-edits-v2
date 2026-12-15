// Visual Director: turns finished narration into a continuity plan of picture guides.
// Pure module (no imports) so plan validation and edit/generate routing are testable without paid calls.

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
};
export type VisualDirectorPlan = { title: string; visual_style: string; audio_mode?: StoryAudioMode; shots: ShotGuide[] };

export const VISUAL_DIRECTOR_SYSTEM = `You are an expert film director and visual continuity supervisor.
Translate finished narration into a sequence of picture guides. Each guide is one keyframe image; the video model animates the motion between consecutive keyframes.

Think like a storyboard artist before writing anything:
- Break every physical action into its natural stages (approach, arrive, reach, sit, write, rise, close). An action that takes motion must never be represented by a single static picture: give it a keyframe where it starts and where it ends.
- Track exact relative distances to room landmarks and the camera (for example "two paces from the table, left of frame") and keep them consistent.
- Track every prop state (closed, open, written in, held in right hand) from shot to shot.

Continuity rules:
1. SPATIAL PERMANENCE: when a shot stays in the same location as the previous shot, use generation_mode "edit_previous" with source_shot_index set to the previous shot. Only use "new_canvas" for the first shot, a different location, a large time jump, or a reverse angle showing unseen background.
2. DELTA-FIRST: for edit_previous, image_prompt must begin "Edit this exact image." then name what stays identical (room, camera, lighting, art style, furniture, character face, hair and clothing) and then state only what changes (pose, position, prop states).
3. For new_canvas, image_prompt fully describes the location, lighting, character appearance and pose in the visual style.
4. motion_direction describes in physical real-world terms how the subject moves from the previous keyframe to this one.
5. Every image is one borderless full-bleed frame from one camera at one instant. Never grids, panels, turnarounds, collages or text.
6. TWO IMAGES PER SCENE: every scene (run of shots in one location) has at least two keyframes. The video model animates each clip from one keyframe (start) to the next keyframe in the same scene (end), so the next clip starts exactly where the last one ended. A new_canvas opens a scene and must be followed by at least one edit_previous shot.
7. Every narration line is covered by at least one shot, in order. Copy each line exactly into narration_line; a line may span several shots.`;

/** Tells the planner how the film will be heard, so blocking, framing and sound cues suit the chosen audio. */
export function audioDirection(mode: StoryAudioMode) {
  if (mode === "in_video") return `Audio: IN-VIDEO SOUND ONLY. There is no narrator; the video model creates all sound inside each clip. Treat the narration lines as the story's spoken words and events. When a line is speech, the character says it on screen: frame the speaker so the face and mouth are clearly visible and keep the speaker the same from start to end keyframe. For every shot write sound_cue: who speaks and the exact words in quotes (taken from the line, short enough for one five-second clip), plus the physical sounds of the action (footsteps, chair scrape, pages, door) and the room's ambience. Plan actions that make their sound visibly on screen.`;
  if (mode === "mixed") return `Audio: NARRATION PLUS IN-VIDEO SOUND. A narrator reads every narration line over the film, and the video model also creates sound inside each clip, played quietly beneath the narrator. Characters must not speak or move their lips as if talking, so nothing competes with the narrator. For every shot write sound_cue: only the physical sounds of the action (footsteps, chair scrape, pen on paper, book closing) and the room's ambience, ending with "No speech." Plan actions that make their sound visibly on screen.`;
  return `Audio: NARRATION ONLY. A narrator reads every narration line over silent clips. Characters do not speak or move their lips as if talking; pace the visible action to the narrator's sentences. Set sound_cue to an empty string for every shot.`;
}

const str = { type: "string" };
export const visualDirectorWire = {
  type: "object", additionalProperties: false, required: ["title", "visual_style", "shots"],
  properties: {
    title: str, visual_style: str,
    shots: { type: "array", minItems: 1, maxItems: 48, items: shotWire() },
  },
};
function shotWire() {
  return {
      type: "object", additionalProperties: false,
      required: ["shot_index","narration_line","location_id","generation_mode","source_shot_index","camera","locked_invariants","delta_action","motion_direction","needs_motion","image_prompt","sound_cue"],
      properties: {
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
      } };
}
/** Wire for the targeted repair: one end keyframe for each scene the planner left with a single image. */
export const endKeyframesWire = {
  type: "object", additionalProperties: false, required: ["keyframes"],
  properties: { keyframes: { type: "array", items: { type: "object", additionalProperties: false, required: ["after_shot_index", "guide"],
    properties: { after_shot_index: { type: "integer" }, guide: shotWire() } } } },
};

/** Shots that open a scene with no end keyframe after them. */
export function loneSceneShots(plan: VisualDirectorPlan) {
  return (plan?.shots ?? []).filter((s, i, all) => s.generation_mode === "new_canvas" && all[i + 1]?.generation_mode !== "edit_previous").map((s) => s.shot_index);
}

/** Inserts an end keyframe after each named scene opener and renumbers the chain; the scene facts come from the opener, not the model. */
export function insertEndKeyframes(plan: VisualDirectorPlan, ends: { after_shot_index: number; guide: ShotGuide }[]): VisualDirectorPlan {
  const lone = new Set(loneSceneShots(plan));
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

/** Returns a list of continuity problems; empty means the plan is executable. */
export function validateVisualPlan(plan: VisualDirectorPlan, lines: string[], audioMode: StoryAudioMode = "narration"): string[] {
  const issues: string[] = [];
  const shots = plan?.shots ?? [];
  if (!shots.length) return ["The plan has no shots."];
  shots.forEach((s, i) => {
    const n = i + 1;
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
  // Each scene needs a start and end keyframe for the video model.
  shots.forEach((s, i) => {
    if (s.generation_mode === "new_canvas" && shots[i + 1]?.generation_mode !== "edit_previous")
      issues.push(`Shot ${i + 1} opens a scene with only one image; add an edit_previous end keyframe after it.`);
  });
  let cursor = 0;
  const norm = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();
  for (const line of lines.map(norm).filter(Boolean)) {
    const at = shots.findIndex((s, i) => i >= cursor && norm(s.narration_line) === line);
    if (at < 0) { issues.push(`Narration line is not covered in order: "${line.slice(0, 80)}"`); continue; }
    cursor = at;
  }
  return issues;
}

/** Decides how each keyframe is produced: a fresh generation or an edit of the previous image. */
export function executionSteps(plan: VisualDirectorPlan) {
  return plan.shots.map((s) => s.generation_mode === "edit_previous"
    ? { shot: s.shot_index, kind: "edit" as const, source: s.source_shot_index!, prompt: `${s.image_prompt} Preserve this exact visual style: ${plan.visual_style}.` }
    : { shot: s.shot_index, kind: "generate" as const, source: null, prompt: `${plan.visual_style}. ${s.image_prompt}` });
}

/** Splits narration into sentence lines for the planner. */
export function narrationLines(text: string) {
  return text.split(/(?<=[.!?])\s+/).map((l) => l.trim()).filter(Boolean);
}

/** Clips to animate: each consecutive keyframe pair inside a scene, start = previous image, end = edited image. */
export function keyframeClips(plan: VisualDirectorPlan) {
  // Sound cues reach the video model only when the clip keeps its own audio.
  const heard = !!plan.audio_mode && plan.audio_mode !== "narration";
  return plan.shots.slice(1).flatMap((end, i) => end.generation_mode === "edit_previous"
    ? [{ start: i + 1, end: end.shot_index, prompt: `${end.motion_direction}. Camera ${end.camera.camera_motion.replace(/_/g, " ")}. Keep the room, lighting and character identical.${heard && end.sound_cue?.trim() ? ` Sound: ${end.sound_cue.trim()}` : ""}`.slice(0, 3900) }]
    : []);
}
