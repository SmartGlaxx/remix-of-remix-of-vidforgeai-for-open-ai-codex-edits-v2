/** @typedef {"cut" | "board_erase" | "board_pan" | "slide_left" | "slide_right" | "slide_up" | "slide_down" | "drop_down" | "mount_up" | "push_left" | "push_right" | "push_up" | "push_down" | "diagonal_wipe_tl" | "diagonal_wipe_tr" | "curtain_open" | "iris_reveal" | "paper_peel" | "zoom_in_fade" | "zoom_out_fade" | "soft_dissolve"} WhiteboardTransition */
/** @typedef {WhiteboardTransition | "auto"} WhiteboardTransitionMode */

export const whiteboardTransitions = {
  cut: { name: "Cuts only", frames: 0 },
  board_erase: { name: "Dry erase", frames: 21 },
  board_pan: { name: "Board pan", frames: 14 },
  slide_left: { name: "Slide left", frames: 13 },
  slide_right: { name: "Slide right", frames: 13 },
  slide_up: { name: "Slide up", frames: 13 },
  slide_down: { name: "Slide down", frames: 13 },
  drop_down: { name: "Drop down", frames: 13 },
  mount_up: { name: "Lift up", frames: 13 },
  push_left: { name: "Push left", frames: 14 },
  push_right: { name: "Push right", frames: 14 },
  push_up: { name: "Push up", frames: 14 },
  push_down: { name: "Push down", frames: 14 },
  diagonal_wipe_tl: { name: "Wipe from top left", frames: 14 },
  diagonal_wipe_tr: { name: "Wipe from top right", frames: 14 },
  curtain_open: { name: "Curtain open", frames: 15 },
  iris_reveal: { name: "Iris reveal", frames: 16 },
  paper_peel: { name: "Paper peel", frames: 16 },
  zoom_in_fade: { name: "Zoom in and fade", frames: 15 },
  zoom_out_fade: { name: "Zoom out and fade", frames: 15 },
  soft_dissolve: { name: "Soft dissolve", frames: 12 },
};

/** @type {WhiteboardTransition[]} */
export const whiteboardTransitionIds = /** @type {WhiteboardTransition[]} */ (Object.keys(whiteboardTransitions));
/** @type {["auto", ...WhiteboardTransition[]]} */
export const whiteboardTransitionModes = ["auto", ...whiteboardTransitionIds];

/** @returns {value is WhiteboardTransition} */
export function isWhiteboardTransition(value) {
  return typeof value === "string" && Object.hasOwn(whiteboardTransitions, value);
}

/** @returns {WhiteboardTransitionMode} */
export function whiteboardTransitionMode(value) {
  return isWhiteboardTransition(value) ? value : "auto";
}

export function paintsWhiteboardTransition(effect) {
  return isWhiteboardTransition(effect) && whiteboardTransitions[effect].frames > 0;
}

export function whiteboardTransitionSeconds(effect, fps = 30) {
  return isWhiteboardTransition(effect) ? whiteboardTransitions[effect].frames / fps : 0;
}

const mixes = {
  time_passage: ["push_left", "soft_dissolve", "push_up", "push_right", "push_down"],
  new_scene: ["board_erase", "diagonal_wipe_tl", "iris_reveal", "paper_peel", "curtain_open", "diagonal_wipe_tr"],
  camera_cut: ["slide_left", "drop_down", "mount_up", "zoom_out_fade", "slide_right"],
};

export function pickWhiteboardTransition(index, kind, requested = undefined, previous = undefined) {
  if (kind === "same_shot") return "none";
  if (isWhiteboardTransition(requested)) return requested;
  const mix = Object.hasOwn(mixes, kind) ? mixes[kind] : mixes.camera_cut;
  const slot = index % mix.length;
  const effect = mix[slot];
  const canonical = previous === "board_pan" ? "slide_left" : previous;
  return effect === canonical ? mix[(slot + 1) % mix.length] : effect;
}
