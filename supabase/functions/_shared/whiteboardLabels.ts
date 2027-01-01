// Whiteboard scenes may carry the short spoken labels their brief quotes.
// Every other video type keeps the blanket no-text guard.

export const UNIVERSAL_NEGATIVE = "text, typography, words, letters, alphabet, script, logo, watermark, signature, banner, UI, stamps, titles, blurred background elements, distorted anatomy, extra limbs, fused fingers, duplicate objects, static pose, deformed face, mirrored image";

export const WHITEBOARD_NEGATIVE = "long sentences, paragraphs, captions, subtitles, logo, watermark, signature, banner, UI, stamps, blurred background elements, distorted anatomy, extra limbs, fused fingers, duplicate objects, static pose, deformed face, mirrored image";

export function sceneTextRule(whiteboard: boolean) {
  return whiteboard
    ? "Write only the short exact labels the brief quotes, spelled correctly and legible. No sentences, paragraphs, captions, logos or watermarks."
    : "Absolutely no text, letters, words, logos or watermarks.";
}

export function sceneNegativePrompt(whiteboard: boolean) {
  return whiteboard ? WHITEBOARD_NEGATIVE : UNIVERSAL_NEGATIVE;
}

export function sanitizeScenePrompt(raw: string, allowLabels = false): string {
  let s = raw;
  // strip section labels like "HOOK (0:00 - 0:30)" or "RISING ACTION (2:00 - 5:00)"
  s = s.replace(/\b(HOOK|CONTEXT|RISING\s+ACTION|CLIMAX|RESOLUTION|INTRO|OUTRO|CONCLUSION)\s*\([^)]*\)/gi, "");
  // strip standalone section labels
  s = s.replace(/\b(HOOK|CONTEXT|RISING\s+ACTION|CLIMAX|RESOLUTION|INTRO|OUTRO|CONCLUSION)\b/gi, "");
  // strip timestamps like (0:00 - 0:30)
  s = s.replace(/\(\d+:\d+\s*-\s*\d+:\d+\)/g, "");
  // Label-bearing scenes keep their quoted wording; every other type is stripped.
  if (!allowLabels) {
    s = s.replace(/\b(video\s+title|title|overlay|caption|headline|subtitle|label|text)\s*:\s*[^.]*\.?/gi, "");
    s = s.replace(/["""„‟"'''`][^"""„‟"'''`]{1,120}["""„‟"'''`]/g, "");
    s = s.replace(/\b([A-Z]{2,}(?:\s+[A-Z]{2,}){1,})\b/g, "");
    s = s.replace(/\b(text|letters?|words?|captions?|subtitles?|titles?|headlines?|typography|logos?|watermarks?)\b/gi, "");
  }
  return s.replace(/\s{2,}/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
}
