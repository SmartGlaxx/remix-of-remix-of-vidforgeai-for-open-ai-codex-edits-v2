export const whiteboardStyleCategories = ["Realistic & 3D", "Illustration & Print", "Black & White"];

const [realistic, illustration, monochrome] = whiteboardStyleCategories;
const isolated = "Use a pure blank white background (#FFFFFF): uniform solid white in every corner and between subjects, with generous white margins. Keep the foreground subjects and ink islands distinct and self-contained. No scenery, environment, sky, horizon, room, walls, floor, landscape, borders, outer frame, vignette, or cast/drop shadows. Omit all generated lettering, words and captions so they can be placed separately. Leave the drawing hand and marker out of the artwork.";
export const classicWhiteboardDirection = "One clipart composition on uniform #FFFFFF paper, including every corner and all gaps between subjects. Preserve generous white margins on every side. Use smooth closed contours, flat solid colors, and consistent dark outlines. Draw clear faces and hands with readable silhouettes. Stage one concept as distinct ink islands separated by generous pure-white gaps. Arrange subjects and props in explanation order. Keep each object self-contained so its outline and fill can be revealed before the next object. Leave the drawing hand and marker out of the artwork. No background tint, vignette, drop shadow, ground plane, paper texture, gradients, pencil hatching, watercolor washes, or text.";

const style = (id, name, category, description, medium, blackAndWhite = false) => ({
  id, name, category, description,
  direction: medium + " " + isolated,
  ...(blackAndWhite ? { monochrome: true } : {}),
});

export const whiteboardStyles = [
  style("classic-clipart", "Classic whiteboard clipart", illustration, "Closed outlines and flat colors.",
    "Isolated 2D vector explainer clipart on a pure blank white background (#FFFFFF). " + classicWhiteboardDirection),
  style("hyper-realistic", "Hyper-realistic studio photo", realistic, "Natural skin, fabric and material detail.",
    "Photograph-like isolated subjects with realistic fine detail and crisp exposures. Keep white clothing distinct from the background with a visible seam or shaded edge. Use studio lighting on the subject only."),
  style("editorial-photo", "Clean editorial photography", realistic, "Polished editorial portraits and objects.",
    "Studio cutout editorial photography with controlled colors, contemporary styling and readable expressions. Keep all photographic effects inside the subject silhouette."),
  style("product-render", "Photorealistic 3D render", realistic, "Precise surfaces and realistic materials.",
    "Photorealistic 3D product render with crisp edges and convincing materials. Confine specular highlights, reflections and shading to the object. Do not render a studio set."),
  style("stylized-3d", "Stylized 3D cartoon", realistic, "Rounded 3D characters with expressive faces.",
    "Appealing stylized 3D figurines with rounded forms, clear facial expressions and vivid matte materials. Keep the silhouettes strong."),
  style("claymation", "Clay stop-motion", realistic, "Sculpted clay and tactile details.",
    "Hand-sculpted clay stop-motion models with expressive poses and subtle fingerprints in the colored clay only. Keep the outlines distinct."),
  style("paper-cutout", "Layered paper cutout", realistic, "Overlapping shapes made from colored paper.",
    "Build each subject from crisp overlapping colored-paper pieces. Indicate layer order through color changes inside the silhouette; omit all contact shadows and paper texture from the background."),
  style("low-poly", "Low-poly 3D geometric", realistic, "Blocky silhouettes and faceted color.",
    "Simplified low-poly 3D subjects formed by large geometric facets. Use strong color separation and avoid wireframes that break up the silhouette."),
  style("black-white-ink", "Black & white marker ink", monochrome, "Crisp black strokes and white interiors.",
    "Strict black ink and white only. Draw closed contours and expressive black felt-tip details with controlled line weight.", true),
  style("graphite-pencil", "Graphite pencil sketch", monochrome, "Fine pencil contours and restrained shading.",
    "Graphite gray pencil drawing with firm contour lines, buildable hatching, and visible detail around light areas. Confine graphite shading to each shape.", true),
  style("charcoal-sketch", "Charcoal drawing", monochrome, "Deep black tones and soft charcoal texture.",
    "Use bold charcoal contours, textured charcoal blacks and broadly shaded volumes. Keep dust and smearing inside each silhouette.", true),
  style("ballpoint-pen", "Ballpoint pen sketch", monochrome, "Tight hatching and deliberate pen lines.",
    "Use a black ballpoint pen look with slightly varied pressure and directional crosshatching inside a continuous thin silhouette.", true),
  style("bw-photo", "Black & white studio photo", monochrome, "Grayscale studio photography with clear edges.",
    "Produce sharp high-contrast grayscale studio photography with distinct edges around pale clothing. Keep studio lighting on the subject only.", true),
  style("stipple-ink", "Stipple & pointillism ink", monochrome, "Volumes built from tight clusters of ink dots.",
    "Draw firm thin black silhouettes and model volume with tightly spaced stipple ink inside each object. Keep sparse dots out of the subject gaps.", true),
  style("woodcut-engraving", "Vintage woodcut engraving", monochrome, "Carved strokes and expressive black masses.",
    "Vintage monochrome woodcut engraving with coarse black lines and directional carved white highlights inside a strong silhouette.", true),
  style("manga-screentone", "Manga screentone", monochrome, "Expressive ink contours and gray dot tones.",
    "Mono manga-style spot art, with clear facial expressions, fine ink contours and localized gray screentone fills. No panels or lettering.", true),
  style("black-silhouette", "Bold black silhouette", monochrome, "Flat black shapes with readable gestures.",
    "Solid flat black silhouette shapes with distinct proportions, props and gestures. Use white cut-ins only to improve legibility, without gray shading.", true),
  style("architectural-draft", "Architectural line drawing", monochrome, "Technical line weights and precise geometry.",
    "A clean black-and-white architectural drawing of the subject, with precisely weighted outlines and selective construction details within the shape. No rulers, grid, notation or typography.", true),
  style("marker-sketch", "Hand-drawn felt marker", illustration, "Confident outlines and streaked color fills.",
    "Draw expressive hand-drawn felt-marker contours with broad, slightly streaked fill inside each closed shape, keeping tiny marks to a minimum."),
  style("colored-pencil", "Colored pencil illustration", illustration, "Layered color with controlled pencil texture.",
    "Build rich colored-pencil layers and fine hatching inside a continuous, clearly darker colored contour. Keep every stroke inside its subject."),
  style("watercolor-wash", "Watercolor spot illustration", illustration, "Translucent washes with soft color variation.",
    "Paint small watercolor spot illustrations with lively pigment variation inside a clearly defined colored or ink edge. Keep washes and bloom inside the subject."),
  style("gouache-paint", "Gouache painted art", illustration, "Opaque paint with a matte finish.",
    "Use opaque matte gouache, broad brush shapes and small color variations. Keep brush texture and painting inside clearly defined silhouettes."),
  style("pastel-chalk", "Soft chalk pastel", illustration, "Soft pigment with defined foreground shapes.",
    "Use soft colored chalk pastel with visible texture within each shape and a defined colored rim. Do not let dust, smears, or chalkboard texture extend into the white."),
  style("comic-halftone", "Comic ink & halftone", illustration, "Bold ink and punchy print dots.",
    "Use chunky comic ink outlines and punchy color with localized halftone tones. Draw a single moment without panels, sound effects, bubbles or lettering."),
  style("ligne-claire", "Ligne claire clear-line", illustration, "Uniform lines and clean, flat color.",
    "Use clear-line illustration with thin uniform dark contours and controlled flat color. Keep costumes, facial expressions and props legible."),
  style("flat-vector", "Flat modern vector", illustration, "Simple forms and a refined color palette.",
    "Modern flat-vector cutouts built from clean, geometric closed shapes. Use a tight, distinct color palette and strong readable silhouettes."),
  style("isometric-vector", "Isometric tech vector", illustration, "Clean isometric objects and diagrams.",
    "Use exact isometric angles and geometric vector shapes. Keep each subject independently readable without an enclosing tile or ground plane."),
  style("editorial-cartoon", "Editorial spot cartoon", illustration, "Economical drawing with expressive poses.",
    "Design a compact editorial cartoon with intelligent exaggeration, expressive faces and restrained color. Avoid lettering and captions."),
  style("risograph-print", "Two-tone risograph print", illustration, "Limited inks with textured overprint.",
    "Two-color risograph print with slightly grainy overprint and limited ink registration shifts. Keep the color and grain inside firm subject silhouettes."),
  style("linocut-print", "Linocut block print", illustration, "Strong carved lines and flat blocks of color.",
    "Color linocut print with hand-carved texture, firm shapes, and overlapping blocks of ink. Keep carving, grain, and all color inside the subjects."),
  style("rubber-hose", "Vintage rubber-hose cartoon", illustration, "Bendy limbs and lively cartoon expressions.",
    "Use vintage rubber-hose cartoon anatomy, bendable limbs, assertive dark contours and a simple warm palette. Keep props and expressions bold."),
  style("neon-marker", "Bold color-accent sketch", illustration, "Dark lines with vivid pops of marker color.",
    "Use confident dark sketch contours and brilliant neon marker accents within each object. Keep the neon ink from glowing onto the background."),
];

export const defaultWhiteboardStyle = whiteboardStyles[0].id;
const byId = new Map(whiteboardStyles.map(preset => [preset.id, preset]));

export function getWhiteboardStyle(id) {
  return byId.get(id) ?? whiteboardStyles[0];
}

export const whiteboardFonts = {
  auto: "Match image style (suggested)",
  sans: "DM Sans",
  marker: "Caveat",
  serif: "Cormorant Garamond",
  condensed: "Barlow Condensed",
  mono: "DM Mono",
};

const letteringThemes = {
  [realistic]: { font: "serif", ink: ["#203146", "#a04329", "#187354", "#3c3051"] },
  [illustration]: { font: "marker", ink: ["#223850", "#a53758", "#067361", "#533575"] },
  [monochrome]: { font: "sans", ink: ["#202020", "#393939", "#484848", "#2c2c2c"] },
};

const letteringAccents = {
  "classic-clipart": { ink: ["#19445b", "#ac3c32", "#186f4b", "#49396f"] },
  "stylized-3d": { font: "sans", ink: ["#293c75", "#a22767", "#087368", "#784623"] },
  claymation: { font: "marker", ink: ["#a6452e", "#47416b", "#31743d", "#2b4f68"] },
  "paper-cutout": { font: "condensed", ink: ["#aa453e", "#0d7267", "#4a386e", "#27465f"] },
  "product-render": { font: "sans" },
  "low-poly": { font: "condensed" },
  "black-white-ink": { font: "marker" },
  "graphite-pencil": { font: "marker" },
  "charcoal-sketch": { font: "serif" },
  "ballpoint-pen": { font: "marker" },
  "bw-photo": { font: "serif" },
  "woodcut-engraving": { font: "serif" },
  "manga-screentone": { font: "condensed" },
  "black-silhouette": { font: "condensed" },
  "architectural-draft": { font: "mono" },
  "comic-halftone": { font: "condensed", ink: ["#343778", "#ad2f58", "#146780", "#743323"] },
  "watercolor-wash": { font: "serif", ink: ["#37502f", "#a53163", "#1d648e", "#694425"] },
  "gouache-paint": { ink: ["#117252", "#a13d46", "#4e4173", "#254562"] },
  "flat-vector": { font: "sans", ink: ["#235064", "#a23683", "#0b7351", "#783622"] },
  "isometric-vector": { font: "mono" },
  "risograph-print": { font: "condensed", ink: ["#aa315a", "#3d4aa6", "#583569", "#245651"] },
  "linocut-print": { font: "serif", ink: ["#343e62", "#a94725", "#187452", "#5b3055"] },
  "neon-marker": { ink: ["#472775", "#007563", "#a82864", "#244676"] },
};

export function whiteboardLetteringTheme(styleId, fontFamily = "auto") {
  const style = getWhiteboardStyle(styleId);
  const theme = { ...letteringThemes[style.category], ...letteringAccents[style.id] };
  const font = fontFamily !== "auto" && Object.hasOwn(whiteboardFonts, fontFamily) ? fontFamily : theme.font;
  return { font, ink: theme.ink };
}
