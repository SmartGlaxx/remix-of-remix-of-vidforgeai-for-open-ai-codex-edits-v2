export const defaultVoice = "eleven_default";
export const elevenVoicePattern = /^eleven_[A-Za-z0-9_-]{1,100}$/;

export function narrationVoice(value: unknown) {
  return typeof value === "string" && elevenVoicePattern.test(value) ? value : defaultVoice;
}
