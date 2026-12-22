import { stickFigureStyle } from "./characterImageStyles.ts";

type StickPreset = {
  name: string;
  rule: string;
  direction: string;
  markers: readonly string[];
};

export const stickPresets = {
  "expressive-wardrobe": {
    name: "Expressive Wardrobe",
    rule: "A signature outfit color for each character",
    direction: "Warm flat vector cartoons with slim dark limbs, filled faces, colorful garments and a matching simple line-art world.",
    markers: [],
  },
  "signature-accessories": {
    name: "Signature Accessories",
    rule: "One distinctive accessory stays with each character",
    direction: "Crisp charcoal and warm ivory line art. Keep clothing and proportions similar so the accessories read clearly.",
    markers: ["round glasses", "a tilted beret", "a knotted scarf", "a bow tie", "a broad headband", "a narrow brimmed hat", "square glasses", "a bandana"],
  },
  "monochrome-patterns": {
    name: "Monochrome Patterns",
    rule: "A bold black-and-white shirt pattern identifies each character",
    direction: "Black ink on white with large high-contrast garment patterns and simple ink limbs. Draw the whole scene in monochrome.",
    markers: ["one horizontal stripe", "a checkerboard panel", "two large dots", "a broad zigzag", "a vertical stripe", "two crossed bands", "a diagonal stripe", "three wide chevrons"],
  },
  "hair-silhouettes": {
    name: "Hair Silhouettes",
    rule: "A recognizable hair outline stays consistent from every angle",
    direction: "Clean colorful cel line art, expressive faces and readable stick limbs. Keep clothing subdued and hair outlines clear.",
    markers: ["a single large curl", "a compact round puff", "a swept-back wave", "a high bun", "a flat cropped top", "a low ponytail", "three pointed tufts", "a short blunt bob"],
  },
  "caricature-linework": {
    name: "Caricature Linework",
    rule: "Permanent facial geometry holds through every expression",
    direction: "Editorial pen linework on off-white paper, restrained slate clothing and very slender stick limbs. Keep faces stylized.",
    markers: ["a long angular nose", "rounded full cheeks", "a square chin", "a small button nose", "a narrow pointed chin", "an elongated jaw", "a wide forehead", "a prominent rounded nose"],
  },
  "proportion-play": {
    name: "Proportion Play",
    rule: "Keep each silhouette’s height and proportions fixed",
    direction: "Clean flat-vector animation with simple matching clothing. Use strong differences in head-to-body ratios and stick-limb length.",
    markers: ["very tall with long legs", "compact with a large head", "broad-shouldered with a short torso", "short with notably long arms", "mid-height with a long torso", "tall with a small round head", "compact with long lower legs", "mid-height with narrow shoulders"],
  },
  "uniform-silhouettes": {
    name: "Uniform Silhouettes",
    rule: "The shape of the outfit signals who each character is",
    direction: "High-contrast navy against warm white. Dress everyone in the same navy and distinguish them through cut and layering.",
    markers: ["a short boxy blazer", "a bib apron with straps", "a long tailored coat", "a fitted waistcoat", "a cropped work jacket", "a knee-length smock", "a long loose tunic", "a belted trench coat"],
  },
  "chalk-glyphs": {
    name: "Chalk Glyphs",
    rule: "A fixed emblem stays in the same place on each character",
    direction: "Bold white chalk figures and expressive faces on matte dark slate. Place one large, clean chalk emblem on each shirt front.",
    markers: ["a star emblem", "a ring emblem", "a triangle emblem", "a square emblem", "a diamond emblem", "a crescent emblem", "a plus emblem", "a spiral emblem"],
  },
  "silent-film-mime": {
    name: "Silent-Film Mime",
    rule: "A habitual gesture and a visual marker identify each character",
    direction: "Black-and-white silent-film illustration with subtle grain and readable stick poses. Show one moment per image.",
    markers: ["thoughtful chin gestures and round spectacles", "broad sweeping gestures and a bow tie", "small deliberate steps and a tall cap", "quick head tilts and a vest", "hands behind the back and a scarf", "clasped hands and a beret", "a gentle shrug and a sash", "a bouncy walk and a headband"],
  },
  "sculpted-3d": {
    name: "Sculpted 3D",
    rule: "Fixed gray cuff engravings identify matching solid figures",
    direction: "Solid very light gray satin porcelain stick figures with filled round heads and the same thick, smooth, continuous curved limbs. Use subtle 3D lighting and solid rounded feet and hands. Preserve one medium-gray inset cuff engraving around each wrist and ankle. Keep bodies opaque and sculpted; expressions use dark carved-looking shapes.",
    markers: ["single broad cuff stripes", "double parallel cuff stripes", "zigzag cuff stripes", "checker cuff bands", "dotted cuff bands", "crossed cuff bands", "diagonal cuff stripes", "scalloped cuff bands"],
  },
} as const satisfies Record<string, StickPreset>;

export type StickPresetId = keyof typeof stickPresets;
export const stickPresetIds = Object.keys(stickPresets) as StickPresetId[];

export const stickWorlds = {
  preset: "Preset environment",
  line_art: "Matching line-art world",
  abstract: "Abstract flat background",
} as const;

export const stickAges = {
  child: "Child",
  teen: "Teenager",
  adult: "Adult",
  middle_aged: "Middle-aged adult",
  older: "Older adult",
} as const;

export const castColors = ["#245FE5", "#DCA400", "#CC3640", "#16865E", "#7947BA", "#BD541D", "#147F91", "#AE487C"] as const;
export const stickCastIds = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;

export type StickCharacter = {
  id: typeof stickCastIds[number];
  name: string;
  color: string;
  garment: string;
  age: keyof typeof stickAges;
  role: string;
  nationality: string;
  marker: string;
};

export type StickFigures = {
  preset: StickPresetId;
  world: keyof typeof stickWorlds;
  cast: StickCharacter[];
};

export const defaultStickFigures: StickFigures = { preset: "expressive-wardrobe", world: "preset", cast: [] };

export function stickSettingsSignature(settings?: StickFigures) {
  if (!settings) return "";
  return JSON.stringify([settings.preset, settings.world, settings.cast.map(person => [
    person.id, person.name, person.color, person.garment, person.age, person.role, person.nationality, person.marker,
  ])]);
}

export function presetMarker(preset: StickPresetId, id: StickCharacter["id"]) {
  const markers: readonly string[] = stickPresets[preset].markers;
  return markers[stickCastIds.indexOf(id)] ?? "";
}

function appearance(settings: StickFigures, person: StickCharacter) {
  if (settings.preset === "expressive-wardrobe") {
    return [`signature ${person.garment} in exact color ${person.color}`, person.marker.trim()].filter(Boolean).join(", ");
  }
  return person.marker.trim() || presetMarker(settings.preset, person.id);
}

export function stickStyleDirection(settings: StickFigures) {
  const preset = stickPresets[settings.preset];
  const world = {
    preset: "Build the story setting and props in the same visual medium as the characters.",
    line_art: "Keep furniture and props simple and geometric with readable line-art silhouettes matching the style.",
    abstract: "Use a plain flat field with only essential geometric props.",
  }[settings.world];
  return [
    stickFigureStyle.direction,
    preset.direction,
    world,
    "Use clean, high-contrast, motion-ready shapes. Thin outlines and limbs must read like 3–5 px equivalent at delivery size, with thicker solid forms for sculpted designs.",
    "Use visible eyes, brows and mouths. Change expressions and poses to match each beat while retaining face design. Keep stylized anatomy and avoid photographic skin or texture.",
  ].join(" ");
}

export function stickIdentityDirection(settings: StickFigures, ids?: readonly string[]) {
  const preset = stickPresets[settings.preset];
  const cast = ids === undefined ? settings.cast : settings.cast.filter(person => ids.includes(person.id));
  const roster = cast.map(person => {
    const background = [stickAges[person.age], person.role.trim(), person.nationality.trim()].filter(Boolean).join(", ");
    return `${person.id} (${person.name.trim() || `Character ${person.id}`}): ${appearance(settings, person)}; ${background}.`;
  }).join(" ");
  return [
    `Identity rule: ${preset.rule}. Preserve each recurring character's assigned identity throughout this story and every keyframe. Never swap or transfer identity markers.`,
    roster,
    !settings.cast.length ? `Assign stable identity markers as characters enter the story. Suggested first three markers: ${(settings.preset === "expressive-wardrobe" ? castColors : preset.markers).slice(0, 3).join(", ")}.` : "",
    "Show only characters present in the shot. Keep age legible through proportions or styling, status through role and relevant props, and nationality through story-specific context without assuming appearance from it.",
  ].filter(Boolean).join(" ");
}

export function stickPictureDirection(settings: StickFigures, ids?: readonly string[]) {
  return `${stickStyleDirection(settings)} ${stickIdentityDirection(settings, ids)} These rules govern any conflicting picture or revision instructions.`;
}
