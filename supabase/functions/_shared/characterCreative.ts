import type { DirectedChapter, PreparationBudget, SceneRecord } from "./automaticDirection.ts";
import type { Shot } from "./filmEngine.ts";
import { planCharacterFilm } from "./characterFilmPlan.ts";
import { formatArt, sceneArtPrompt } from "./formatArt.mjs";
import { narrationFramePlan } from "./narratedCuts.ts";
import { oneFrameReminder } from "./videoFrameComposition.ts";
import type { CharacterImageStyleId } from "./characterImageStyles.ts";

export const animationDensities = [10, 15, 20, 25, 30] as const;
export type FilmStyle = "animated" | "mixed" | "talking";
export type StillMotion = "push" | "pan" | "hold";
export type FilmImage = { path: string; url?: string };

export function mixedChapter(plan: DirectedChapter, seconds: number, density: number, independent = false, measuredFrames?: number[]): DirectedChapter {
  const timeline = measuredFrames ?? narrationFramePlan(plan.shots.map(shot => shot.line), seconds);
  let remaining = Math.floor(timeline.reduce((sum, frames) => sum + frames, 0) * density / 60);
  const animated = new Set<number>();
  const ranked = plan.shots.map((shot, index) => ({ shot, index })).sort((a, b) =>
    (b.shot.direction.animation_priority ?? 1) - (a.shot.direction.animation_priority ?? 1) || a.index - b.index);
  for (const { index } of ranked) {
    if (timeline[index] > remaining) continue;
    animated.add(index);
    remaining -= timeline[index];
  }
  return { ...plan, shots: plan.shots.map((shot, index) => ({
    ...shot, transition: "cut", direction: { ...shot.direction, continuity: "independent",
      ...(independent ? { chain: undefined, single_opening: !animated.has(index), edit_region: null } : {}),
      narration_frames: timeline[index],
      still_motion: animated.has(index) ? undefined : shot.direction.still_motion ?? "push" },
  })) };
}

export function mixedBudget(seconds: number): PreparationBudget {
  const scenes = planCharacterFilm(seconds, true).chapters.reduce((sum, chapter) =>
    sum + Math.ceil(chapter.shots.reduce((total, shot) => total + shot.duration, 0) / 5), 0);
  return { max_image_calls: scenes * 2, max_video_clips: scenes, max_check_calls: 1, image_calls: 0, check_calls: 0 };
}

export function mixedScenePrompt(scene: SceneRecord, shot: Shot, side: "start" | "end", artDirection?: string, imageStyle?: CharacterImageStyleId) {
  const d = shot.direction!;
  const style = imageStyle ? "Follow the selected visual style throughout the film." : formatArt.illustrated;
  return sceneArtPrompt(imageStyle ? "character" : "illustrated", style, "Include only the people and objects requested for this scene.", undefined,
    [artDirection && "Film art direction: " + artDirection.slice(0, 200),
      imageStyle ? "Use the content reference for returning character likeness. Compose this shot from its own brief." :
        "The attached reference sets illustration style and returning character likeness. Compose the requested subject and location independently of other scenes.",
      "Visual: " + shot.visual.slice(0, 400), "Camera: " + d.camera.slice(0, 150),
      side === "end" ? "Show the ending of this one take, after: " + shot.action.slice(0, 200) : "Show the opening of this scene.",
      (side === "end" ? d.end_pose : d.start_pose).slice(0, 200),
      (side === "end" ? d.end_state : d.start_state).slice(0, 200),
      "Scene: " + scene.layout.slice(0, 150) + ". Lighting: " + scene.lighting.slice(0, 100),
      "Scene cast and props: " + JSON.stringify({ cast: scene.cast, props: scene.props }).slice(0, 350),
      "No captions, speech bubbles or lettering.",
      oneFrameReminder,
    ].filter(Boolean).join("\n"));
}

export function independentOpeningPrompt(scene: SceneRecord, shot: Shot, artDirection?: string) {
  const direction = shot.direction!;
  return [
    "Compose one fresh, full-frame opening for this shot: a single camera view of one room at one instant.",
    "Frame the visible subject for this beat. Include only the subjects and props called for by this shot, each appearing exactly once in the same shared space.",
    "Shot: " + shot.visual,
    "Camera: " + direction.camera,
    "At this instant: " + direction.start_state + ". Pose: " + direction.start_pose,
    "Setting: " + scene.layout + ". Materials: " + scene.materials + ". Lighting: " + scene.lighting,
    artDirection && "Film art direction: " + artDirection,
    scene.cast.length && "When a named character returns, keep their appearance consistent: " +
      scene.cast.map(character => character.id + ": " + character.appearance).join("; "),
    oneFrameReminder,
  ].filter(Boolean).join("\n");
}

export function filmImagePrompt(brief: string, talking: boolean) {
  return (talking
    ? "Create one straight-on waist-up or chest-up presenter portrait: one subject, eyes toward camera, face evenly lit, mouth fully visible. Place microphones below the face. Preserve the requested news desk, microphone or podium setting. Landscape 16:9 safe crop. No text or logos."
    : "Create one cohesive wide opening frame for this production: a single continuous location seen from one camera at one instant. Place the main cast named in the brief together in that one space, with distinct faces, silhouettes and wardrobe. Use the requested visual style. Include an on-camera presenter only if the brief asks for one. No extra characters, logos or text.")
    + "\n\nProduction brief: " + brief
    + "\n\n" + oneFrameReminder;
}
