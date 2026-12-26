import type { CharacterImageStyleId } from "./characterImageStyles.ts";
import { cartoons } from "./character-style-samples/cartoons.ts";
import { comics } from "./character-style-samples/comics.ts";
import { drawing } from "./character-style-samples/drawing.ts";
import { realistic } from "./character-style-samples/realistic.ts";
import { tactile } from "./character-style-samples/tactile.ts";

const samples: Record<CharacterImageStyleId, string> = { ...realistic, ...cartoons, ...comics, ...drawing, ...tactile };

export function characterStyleSample(id: CharacterImageStyleId) {
  return samples[id];
}
