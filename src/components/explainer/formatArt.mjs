export const formatArt = {
  silhouette: "Bold solid black silhouette figures against a vivid gradient sky, legible gestures, no facial detail.",
  papercut: "Layered torn-paper collage, visible fibers, flat color and soft cast shadows.",
  motiongraphics: "Clear flat geometric artwork. Place subjects and related objects in the directed positions on a quiet background.",
  kinetic: "Quiet abstract graphic backdrop with generous negative space for separately rendered typography. No text, letters or fake writing.",
  maps: "Clean illustrated map or chronological landscape. Accurate location relationships from the supplied brief, no labels or fake writing; route and labels are rendered separately.",
  scientific: "Accurate clean technical illustration, one system at a time, ample space for separately rendered labels and diagram parts. No text or measurements in image.",
  parallax: "Wide illustrated distant background landscape only, no foreground objects, characters, large trees or near-field structures. Maintain consistent horizon and lighting across the scene.",
  data: "Futuristic dark analytics dashboard with precise geometric shapes, sharp contrast, neon cyan and amber accents.",
};

// The visual constraints precede shot text so the endpoint's prompt limit cannot trim them.
export function sceneArtPrompt(format, direction, host, production, shot) {
  const silhouette = format === "silhouette";
  const cast = silhouette
    ? (host && !host.startsWith("Use props") ? "Keep the recurring subject identifiable only by its outer hairstyle, proportions and costume contour." : "Keep subject contours readable.")
    : host;
  const world = typeof production?.world === "string" ? production.world : JSON.stringify(production?.world ?? "");
  return [
    direction,
    silhouette && "Use one shadow-theatre palette for the film: solid black foreground figures and props, bright amber backlight, muted violet distant shapes. No interior strokes, eyes, skin tones, fabric colors or front lighting. Scene descriptions govern action only.",
    cast,
    !silhouette && production?.style && "Film art style: " + String(production.style).slice(0,200),
    world && "Recurring cast, setting and props (interpret in the selected medium): " + world.slice(0,500),
    "Shot: " + shot,
  ].filter(Boolean).join(" ").slice(0,2500);
}
