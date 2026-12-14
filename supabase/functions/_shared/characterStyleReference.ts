import { characterImageStyle, type CharacterImageStyleId } from "./characterImageStyles.ts";
import { characterStyleSample } from "./characterImageStyleSamples.ts";
import type { ImageStyleReference } from "./imageStyleReference.ts";

export function characterStyleReference(id?: CharacterImageStyleId): ImageStyleReference | undefined {
  const style = characterImageStyle(id);
  if (!style) return;
  return {
    image: new Blob([Uint8Array.from(atob(characterStyleSample(style.id)), character => character.charCodeAt(0))], { type: "image/webp" }),
    direction: style.name + ". " + style.direction,
  };
}
