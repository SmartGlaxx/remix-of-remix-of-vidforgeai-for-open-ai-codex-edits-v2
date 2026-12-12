import { normalizeNarrationEmotion } from "../_shared/narrationEmotion.ts";

// Direction lives in the request, never in the spoken text. Keep ordinary
// bracketed text intact, while removing explicit speech-production cues.
const performanceCue = /\[(?:(?:laugh(?:s|ed|ing|ter)?|chuckl(?:e|es|ing)|giggl(?:e|es|ing)|pause(?:s|d)?|silence|sigh(?:s|ed|ing)?|breath(?:e|es|ing)?|gasps?|whispers?|whispering|emphasis|applause|music|sfx|sound effect|clears? (?:the |his |her )?throat)\b)[^\]\n]*\]/gi;

export function pyaiInput(text: string) {
  return text.replace(performanceCue, " ").replace(/<\/?(?:speak|break|prosody|emphasis|say-as|sub|phoneme|voice|audio)\b[^>]*>/gi, " ")
    .replace(/[ \t]{2,}/g, " ").replace(/ +([.,!?;:])/g, "$1").trim();
}

export async function requestPyaiSpeech(key: string, text: string, voice: string, format: "mp3" | "wav", requested: unknown, send: typeof fetch = fetch) {
  const emotion = requested == null ? undefined : normalizeNarrationEmotion(requested);
  const input = pyaiInput(text);
  if (!input) return Response.json({ error: { code: "empty_input" } }, { status: 400 });
  const synthesize = (direction?: string) => send("https://api.pyai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "pyai-speak", input, voice, response_format: format, stream: false,
      ...(direction && { emotion: direction }) }),
  });
  const response = await synthesize(emotion);
  if (!emotion || (response.status !== 400 && response.status !== 503)) return response;
  const detail = await response.clone().text().catch(() => "");
  const rejected = response.status === 400 && /unsupported_parameter|invalid_emotion|emotion/i.test(detail);
  const unavailable = response.status === 503 && /emotion_unavailable/i.test(detail);
  if (!rejected && !unavailable) return response;
  console.warn("PyAI could not use the requested delivery; retrying once with the voice's neutral delivery.", { voice, emotion, status: response.status });
  // Omitting the field is PyAI's neutral delivery, even on older voices.
  return synthesize();
}
