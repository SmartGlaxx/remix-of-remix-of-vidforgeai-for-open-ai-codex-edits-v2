import { whiteboardStyleSamples } from "./whiteboardStyleSamples.ts";
import { videoTypeStyleSamples } from "./videoTypeStyleSamples.ts";
import { animationVideoTypes, isAnimationVideoType, storyPictureStyle } from "./animationVideoTypes.ts";
import { getWhiteboardStyle } from "./whiteboardStyles.mjs";
import { formatArt } from "./formatArt.mjs";
import { availableCharacterImageStyles } from "./characterImageStyles.ts";
import { characterStyleReference } from "./characterStyleReference.ts";
import type { ImageStyleReference } from "./imageStyleReference.ts";

// Trusted bundled samples only: never fetch an arbitrary reference URL from a caller.
function sample(encoded: string, direction: string): ImageStyleReference {
  return { image: new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], { type: "image/webp" }), direction };
}
const directorStyles: Partial<Record<string, Parameters<typeof characterStyleReference>[0]>> = { Documentary: "documentary", "Comic Book": "comic-ink", Anime: "anime",
  "3D Render": "photoreal-3d" };
export function videoStyleReference(format?: string, whiteboardStyle?: string, directorStyle = "Cinematic"): ImageStyleReference | undefined {
  if (format === "whiteboard") {
    const preset = getWhiteboardStyle(whiteboardStyle);
    return sample(whiteboardStyleSamples[preset.id], preset.name + ". " + preset.direction);
  }
  if (format && isAnimationVideoType(format)) {
    const style = animationVideoTypes[format].styles[0];
    return storyStyleReference(storyPictureStyle(style, format));
  }
  if (format && format !== "director" && videoTypeStyleSamples[format]) {
    return sample(videoTypeStyleSamples[format], (formatArt as Partial<Record<string, string>>)[format] ?? "Match the selected video type's visual medium and color treatment.");
  }
  if (!format || format === "director") {
    const id = directorStyles[directorStyle];
    if (id) return characterStyleReference(id);
    const special: Partial<Record<string, string>> = { "Oil Painting": "Oil on canvas with impasto, palette-knife texture and rich pigment.",
      "Vintage Cyber-Pop": "1980s synthwave, neon accents, retro-futuristic palette and VHS texture.",
      "Editorial Fashion": "High-fashion studio photography, luxury fabric detail and editorial lighting." };
    return sample(videoTypeStyleSamples.director, special[directorStyle] ?? "Cinematic live-action photography, natural textures and film lighting.");
  }
}

export function storyStyleReference(style: string): ImageStyleReference | undefined {
  const preset = availableCharacterImageStyles.find(p => style === p.id || style === p.name || style.startsWith(p.name + "."));
  return preset ? characterStyleReference(preset.id) : undefined;
}
