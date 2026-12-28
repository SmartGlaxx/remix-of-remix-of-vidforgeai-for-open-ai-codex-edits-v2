import { normalizeNarrationEmotion } from "../_shared/narrationEmotion.ts";

const taggedModel = /^(eleven_v3|eleven_v4(?:_turbo)?)$/;
export const elevenLabsTimeoutMs = 135_000;

export function elevenLabsText(text: string, model: string) {
  if (taggedModel.test(model)) return text.replace(/<break\b[^>]*>/gi, " [pause] ");
  // Legacy models use SSML pauses and may read bracketed performance cues aloud.
  return text.replace(/\[pause(?::\s*(\d+(?:\.\d+)?)s)?\]/gi, (_, seconds) =>
    ` <break time="${Math.min(3, Number(seconds ?? 1))}s" /> `)
    .replace(/\[[^\]]*\]/g, " ").replace(/ {2,}/g, " ").trim();
}

export function requestElevenLabsSpeech(
  key: string, text: string, voiceId: string, model: string, wav: boolean, send = fetch, emotion?: unknown, sampleRate = 44100, withTimestamps = false,
) {
  const format = wav ? `pcm_${sampleRate}` : "mp3_44100_128";
  const delivery = normalizeNarrationEmotion(emotion);
  const performance = taggedModel.test(model) && delivery !== "neutral" && !/\[[^\]]*\]/.test(text)
    ? `[${delivery}] ${text}` : text;
  return send(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}${withTimestamps ? "/with-timestamps" : ""}?output_format=${format}`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      text: elevenLabsText(performance, model),
      model_id: model,
      voice_settings: taggedModel.test(model)
        ? { stability: 0.5 }
        : { stability: 0.35, similarity_boost: 0.75, style: 0.45, use_speaker_boost: true },
    }),
    signal: AbortSignal.timeout(elevenLabsTimeoutMs),
  });
}

export function elevenLabsError(status: number) {
  if (status === 401 || status === 403) return "ElevenLabs rejected this request. Check ELEVENLABS_API_KEY and its permissions.";
  if (status === 429) return "ElevenLabs rate or concurrency limit reached. Try again shortly.";
  return `ElevenLabs speech generation failed (HTTP ${status}). Check the voice, model, output format and available credits.`;
}

export function wavFromPcm(pcm: Uint8Array, sampleRate = 44100) {
  if (!pcm.length || pcm.length % 2) throw new Error("Invalid ElevenLabs PCM audio");
  const wav = new Uint8Array(44 + pcm.length);
  const view = new DataView(wav.buffer);
  const label = (offset: number, value: string) => wav.set(new TextEncoder().encode(value), offset);
  label(0, "RIFF");
  view.setUint32(4, wav.length - 8, true);
  label(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, "data");
  view.setUint32(40, pcm.length, true);
  wav.set(pcm, 44);
  return wav;
}
