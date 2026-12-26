import { CHARACTER_CLIP_SECONDS } from "./characterVideo.ts";
import type { Shot } from "./filmEngine.ts";
import { assertPreparedShot, requiresExtraction, sharesBoundary } from "./automaticDirection.ts";
import { sharesSpatialKeyframe } from "./spatialBoundary.ts";

/** Use saved storyboard boundaries so paired clips can render in parallel. */
export function pairedAnimationRequest(shot: Shot, owner: string, next?: Shot) {
  if (shot.direction) assertPreparedShot(shot);
  const image_path = shot.board_start_path ?? shot.frame_path ?? shot.image_path;
  // Old independently planned drafts may only have an opening picture.
  const sharedEnd = next?.direction?.continuity === "shared" && next.transition === "continue" ? next.board_start_path : undefined;
  const end_image_path = sharedEnd ?? shot.board_end_path ?? image_path;
  const motion = shot.direction?.motion_prompt ?? `${shot.visual}
Physical action: ${shot.action}`;
  return {
    action:"submit", request_id:shot.request_id, owner_id:owner, duration:CHARACTER_CLIP_SECONDS, image_path, end_image_path,
    prompt:("Animate one continuous take between the supplied opening and ending keyframes. Keep the cast, props and setting consistent. No on-screen text. " + motion).slice(0,4000),
  };
}

// Chained shots use the decoded predecessor ending; older paired shots can render independently.
export function filmAnimationRequest(shot: Shot, owner: string, audioMode: string, previous?: Shot) {
  if (shot.direction) assertPreparedShot(shot);
  if (requiresExtraction(shot) && !shot.frame_path) throw new Error("Waiting for the preceding final frame");
  const chain = shot.direction?.chain;
  const image = requiresExtraction(shot) ? shot.frame_path : shot.board_start_path ?? shot.image_path;
  if (chain && (!chain.first_frame || chain.first_frame.path !== image ||
    (shot.board_end_path === image && !sharesSpatialKeyframe(shot.direction)) ||
    (requiresExtraction(shot) && (!previous?.direction?.chain?.last_frame ||
      chain.first_frame.predecessor_id !== previous.id ||
      chain.first_frame.sha256 !== previous.direction.chain.last_frame.sha256 ||
      image !== previous.direction.chain.last_frame.path)))) {
    throw new Error("The selected opening does not match its saved chain boundary.");
  }
  if (chain && shot.transition === "continue" && shot.direction?.continuity === "shared" && !sharesBoundary(shot, previous)) {
    throw new Error("The planned opening does not match the preceding storyboard ending.");
  }
  const choreography = shot.direction?.spatial && chain
    ? `One continuous take. Camera: ${shot.direction.camera}. ${chain.camera_end === shot.direction.camera && !shot.direction.spatial.kinematic_movements.length
      ? "Hold the framing and allow natural subtle movement in the established poses."
      : chain.camera_mode === "static"
      ? "Lock the camera, lens and background while the subjects perform the ordered movements."
      : chain.camera_end === shot.direction.camera
        ? "Track the directed subject movement smoothly with the established lens and framing. Stay on the same side of the action axis."
        : `Move the camera smoothly to: ${chain.camera_end}. Stay on the same side of the action axis.`} Preserve faces, wardrobe, lighting, contact and prop ownership. Coordinates are stage directions, never lettering.\n`
    : chain ? [
    `Start camera: ${shot.direction!.camera.slice(0, 240)}. End camera: ${chain.camera_end.slice(0, 240)}.`,
    chain.camera_mode === "static" ? "Lock the camera." : "Carry out the directed subject or camera move smoothly.",
    "Keep the reference room, lighting, wardrobe and cast. Preserve all props and holders except during the directed action.",
    `Action: ${shot.action}. Changes: ${JSON.stringify(chain.changes).slice(0, 500)}.`,
  ].join(" ") + "\n" : "";
  const continuity = shot.transition === "continue"
    ? chain && shot.direction?.continuity === "shared" ? "Start at the shared storyboard frame. Follow the next beat from this planned pose and prop placement." : chain ? "Start at the exact previous ending. Perform the new beat from that pose and prop placement." : "Continue the movement from this exact frame. Previous action: " + (previous?.action ?? "") + ". Preserve pose, props, direction and camera."
    : "Start at the composed opening frame.";
  return {
    ...(shot.direction?.spatial ? { spatial_frames: shot.direction.narration_frames ?? shot.duration * 24 } : {}),
    action: "submit", model:"ltx", audio_enabled: audioMode !== "uploaded", request_id: shot.request_id, owner_id: owner,
    image_path: image, ...(chain ? {require_end_frame:true} : {}), ...(shot.board_end_path ? { end_image_path: shot.board_end_path } : {}), duration: shot.duration,
    prompt: `${continuity}\n${choreography}${(shot.direction?.spatial ? shot.direction.motion_prompt : chain ? shot.direction?.motion_prompt.slice(0,1600) : shot.direction?.motion_prompt) ?? `${shot.visual}\nPhysical action: ${shot.action}`}\nNo on-screen lettering, floating figures or numerical graphics. One continuous take. No dissolve, frozen-picture crossfade, midpoint cut or camera morph.\n${audioMode === "native" ? `Native scene sound; dialogue, if appropriate: ${shot.line}` : "Environmental sound only. No speech, no dialogue, no music; narration will be added separately."}`.slice(0, 4000),
  };
}
