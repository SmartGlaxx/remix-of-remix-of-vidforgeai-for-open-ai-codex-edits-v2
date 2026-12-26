import { characterImageStyle, type CharacterImageStyleId } from "./characterImageStyles.ts";

export const animationVideoTypes = {
  "frame-by-frame": {
    styles: ["cel", "anime", "graphite", "colored-pencil"],
    picture: "Hand-drawn animation artwork with clean, readable poses and consistent drawing tools.",
    motion: "Hand-drawn pose-to-pose animation with clear anticipation, follow-through and a cadence of drawings held for two frames.",
  },
  "3d-animation": {
    styles: ["stylized-3d", "photoreal-3d", "low-poly", "chibi"],
    picture: "Show real volume through dimensional forms, coherent surface materials and contact shadows.",
    motion: "Smooth dimensional CGI motion. Preserve the volume and materials of the character as it moves through space.",
  },
  "stop-motion": {
    styles: ["clay", "felt", "paper-cutout", "shadow-puppet"],
    picture: "A physical tabletop miniature set. Light the puppets and props as tangible handmade objects.",
    motion: "Tabletop stop-motion cadence with discrete held poses. Keep the miniature set and lighting stable. Preserve the physical textures.",
  },
  rotoscoping: {
    styles: ["ligne-claire", "comic-ink", "ink-wash", "charcoal"],
    picture: "Draw over a plausible live-action composition, with natural human proportions and contours following physical forms.",
    motion: "Rotoscope-style motion following realistic live-action timing, weight shifts and anatomy. Keep traced contours attached to the moving forms.",
  },
} as const satisfies Record<string, { styles: readonly CharacterImageStyleId[]; picture: string; motion: string }>;

export type AnimationVideoType = keyof typeof animationVideoTypes;

export function isAnimationVideoType(value: string): value is AnimationVideoType {
  return Object.prototype.hasOwnProperty.call(animationVideoTypes, value);
}

export function animationStyle(type: AnimationVideoType, saved: unknown): CharacterImageStyleId {
  const styles: readonly CharacterImageStyleId[] = animationVideoTypes[type].styles;
  return styles.find(id => id === saved) ?? styles[0];
}

export function storyPictureStyle(style: CharacterImageStyleId, type?: AnimationVideoType) {
  const selected = characterImageStyle(style)!;
  return [selected.name + ".", type ? animationVideoTypes[type].picture : "", selected.direction].filter(Boolean).join(" ");
}

export function animationClipPrompt(type: AnimationVideoType, style: string, motion: string) {
  return (animationVideoTypes[type].motion + " Preserve this image style throughout: " + style + " " + motion).slice(0, 4000);
}
