export type ImageStyleReference = { image: Blob; direction: string };

export function imageStyleInstructions(style: ImageStyleReference, hasSubject: boolean) {
  const reference = hasSubject ? "Use image 1 for the character, objects and setting when requested. Image 2 is the visual style sample." :
    "The attached image is the visual style sample.";
  return `${reference} Match its medium, linework, shading, lighting, color palette, saturation, shade and texture faithfully. Do not substitute a generic cartoon, cinematic palette or colored marker treatment. Visual style: ${style.direction}
Take the characters, props, pose, setting and camera composition from the shot brief. Do not copy the style sample's subject, prop arrangement, or composition.`;
}

export function addImageReferences(form: FormData, source?: Blob, sourceName = "film-reference.png", style?: ImageStyleReference) {
  if (source && style) {
    form.append("image[]", source, sourceName);
    form.append("image[]", style.image, "visual-style.webp");
  } else if (style) {
    form.append("image", style.image, "visual-style.webp");
  } else if (source) {
    form.append("image", source, sourceName);
  }
}
