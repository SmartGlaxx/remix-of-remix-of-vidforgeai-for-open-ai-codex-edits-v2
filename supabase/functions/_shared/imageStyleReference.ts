export type ImageStyleReference = { image: Blob; direction: string };

export type SubjectImageReference = { image: Blob; name: string; label: string };

export function imageStyleInstructions(style: ImageStyleReference, subjects: number | boolean) {
  const count = Number(subjects);
  const reference = count > 1 ? `Image ${count + 1} is the visual style sample.` :
    count === 1 ? "Use image 1 for the character, objects and setting when requested. Image 2 is the visual style sample." :
    "The attached image is the visual style sample.";
  return `${reference} Match its medium, linework, shading, lighting, color palette, saturation, shade and texture faithfully. Do not substitute a generic cartoon, cinematic palette or colored marker treatment. Visual style: ${style.direction}
Take the characters, props, pose, setting and camera composition from the shot brief. Do not copy the style sample's subject, prop arrangement, or composition.`;
}

export function addImageReferences(form: FormData, source?: Blob, sourceName = "film-reference.png", style?: ImageStyleReference, subjects: SubjectImageReference[] = []) {
  const files = [
    ...(source ? [{ image: source, name: sourceName }] : []),
    ...subjects,
    ...(style ? [{ image: style.image, name: "visual-style.webp" }] : []),
  ];
  for (const { image, name } of files) form.append(files.length > 1 ? "image[]" : "image", image, name);
}
