export const narrationEmotions = ["neutral", "happy", "sad", "angry", "fearful", "surprised"] as const;

export type NarrationEmotion = typeof narrationEmotions[number];

export function normalizeNarrationEmotion(value: unknown): NarrationEmotion {
  const emotion = typeof value === "string" ? value.trim().toLowerCase() : "";
  return narrationEmotions.find(item => item === emotion) ?? "neutral";
}

export const emotionDirection = "Choose direction.emotion for each spoken beat based on its dramatic context. Use happy for triumphs, celebrations or uplifting conclusions; surprised for twists or unexpected discoveries; fearful for suspense, danger or warnings; sad for setbacks or reflective loss; angry for conflict or moral outrage; neutral for calm, factual exposition. Avoid forced emotion changes. Write only words meant to be spoken. Do not include SSML, bracketed performance cues, or stage directions in narration.";

export function defaultDeliveryBrief(value: unknown) {
  return `The project's baseline delivery is "${normalizeNarrationEmotion(value)}". Use it when the beat does not call for a distinct emotion.`;
}
