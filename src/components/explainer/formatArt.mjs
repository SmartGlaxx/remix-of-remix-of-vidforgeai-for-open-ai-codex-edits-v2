import { getWhiteboardStyle } from "./whiteboardStyles.mjs";

export const formatArt = {
  illustrated: "One clean editorial storybook illustration. Use the same drawn proportions, contour weight, flat cel shading and palette throughout. Never switch to photographic skin, CGI or comic inking.",
  comic: "Single borderless full-bleed inked graphic novel scene, never a comic page or framed panel. Lock brush weight, shadow shapes, costume and palette. No speech bubbles, empty balloons, thought bubbles, caption boxes, lettering or sound-effect glyphs.",
  silhouette: "Bold solid black silhouette figures against a vivid gradient sky, legible gestures, no facial detail.",
  papercut: "One continuous borderless paper-textured illustration with visible fibers and flat color. No layered pictures, collage, stacked panels or inset images.",
  motiongraphics: "Clear flat geometric artwork. Place subjects and related objects in the directed positions on a quiet background.",
  kinetic: "Quiet abstract graphic backdrop with generous negative space for separately rendered typography. No text, letters or fake writing.",
  maps: "Clean illustrated map or chronological landscape. Accurate location relationships from the supplied brief, no labels or fake writing; route and labels are rendered separately.",
  scientific: "Accurate clean technical illustration, one system at a time, ample space for separately rendered labels and diagram parts. No text or measurements in image.",
  parallax: "Wide illustrated distant background landscape only, no foreground objects, characters, large trees or near-field structures. Maintain consistent horizon and lighting across the scene.",
  data: "One continuous borderless data visualization with precise geometric shapes, sharp contrast, neon cyan and amber accents. No dashboard boxes, tiled charts or separate image panels.",
};

// Legacy boards used every action as a reference to the opening role.
// New compositions only opt in when the planner bound a recurring identity.
function usesOpeningRole(scene) {
  const type = scene?.direction?.before?.match(/^\[(person|group|recurring|objects|hands) · /u)?.[1];
  return type ? type === "recurring" : !!scene?.whiteboardAction;
}

// The first saved illustration doubles as the film's visual reference. No extra generation.
export function usesArtReference(format, scenes = []) {
  if (format === "whiteboard") return usesOpeningRole(scenes[0]);
  return ["illustrated", "comic", "silhouette", "papercut"].includes(format);
}

export function referenceOptions(format, scenes, index = 0) {
  if (!usesArtReference(format, scenes)) return {};
  if (format === "whiteboard" && (index === 0 || !usesOpeningRole(scenes[index]))) return {};
  const reference = scenes[0]?.image ?? scenes[0]?.image_url;
  return reference ? { reference_image_url: reference } : {};
}

// Saved whiteboard plans may start with the old production and setting header.
export function whiteboardForeground(shot) {
  return shot.replace(/^[\s\S]*?\bSetting: [\s\S]*?\bSubject: /i, "")
    // Remove the production artist, not the hands of a person in the story.
    .replace(/\b(?:(?:a|an|the|single|isolated|human|realistic|disembodied|artist(?:'s)?|drawing)\s+)*(?:hand|arm)\s+(?:drawing|sketching|illustrating|tracing|rendering|painting)\s+(?:an?\s+|the\s+)?/gi, "")
    .trim();
}

// The visual constraints precede shot text so the endpoint's prompt limit cannot trim them.
export function sceneArtPrompt(format, direction, host, production, shot, whiteboardStyle = undefined) {
  if (format === "whiteboard") {
    return [
      getWhiteboardStyle(whiteboardStyle).direction,
      "Keep only foreground descriptions, including subject poses, costumes and props. Ignore any setting or lighting mentioned in these notes.",
      whiteboardForeground(shot),
    ].filter(Boolean).join(" ").slice(0,2500);
  }
  const silhouette = format === "silhouette";
  const cast = silhouette
    ? (host && !host.startsWith("Use props") ? "Keep the recurring subject identifiable only by its outer hairstyle, proportions and costume contour." : "Keep subject contours readable.")
    : host;
  const world = typeof production?.world === "string" ? production.world : JSON.stringify(production?.world ?? "");
  return [
    "Exactly one borderless full-bleed image, one continuous composition at one moment. No grid, split screen, layered or inset pictures, outer frame, border, or lines/boxes demarcating images. Natural object outlines are allowed; different moments belong in separate shots.",
    direction,
    usesArtReference(format) && "When a reference is attached, redraw the requested event using its exact illustration medium, palette, proportions, facial construction and contour treatment. Scene instructions describe action and framing only. Compose a new shot; retain likeness when the same person returns.",

    silhouette && "Use one shadow-theatre palette for the film: solid black foreground figures and props, bright amber backlight, muted violet distant shapes. No interior strokes, eyes, skin tones, fabric colors or front lighting. Scene descriptions govern action only.",
    cast,
    !usesArtReference(format) && production?.style && "Film art style: " + String(production.style).slice(0,200),
    world && "Recurring cast, setting and props (interpret in the selected medium): " + world.slice(0,500),
    "Shot: " + shot,
  ].filter(Boolean).join(" ").slice(0,2500);
}
