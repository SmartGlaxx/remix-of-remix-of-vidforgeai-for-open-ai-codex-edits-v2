import { speechBatchAction } from "./batches.ts";
import { defaultSpeechModel } from "../_shared/speechBatch.ts";
import { elevenLabsError, requestElevenLabsSpeech, wavFromPcm } from "./elevenlabs.ts";
import { ElevenLabsConcurrencyError, guardedElevenLabsSpeech } from "./elevenlabsConcurrency.ts";
import { stripPerformanceTags } from "../_shared/narrationPerformance.ts";
import { alignedWords, type NarrationWord } from "../_shared/whiteboardCues.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";

import { defaultVoice, elevenVoicePattern } from "../_shared/narrationVoice.ts";

type CatalogVoice = { id: string; name: string; gender?: "male" | "female"; accent: string; previewUrl?: string };
let voiceCatalog: { expires: number; voices: CatalogVoice[] } | null = null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    if (body?.action === "list_voices") return await listElevenLabsVoices();
    if (body?.job_id || body?.endpoint_id) return errJson("Legacy speech jobs are paused. Confirm a new ElevenLabs voiceover before retrying.");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const privateChapter = body?.private_chapter === true && !!serviceKey &&
      req.headers.get("Authorization") === `Bearer ${serviceKey}`;
    if (body.action === "batch_part" || body.action === "assemble") {
      const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey!);
      const bearer = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
      const { data, error } = await admin.auth.getUser(bearer);
      if (error || !data.user) return json({ error: "Sign in to generate narration." }, 401);
      return await speechBatchAction(body, data.user.id, admin,
        (part, capture) => elevenLabsSpeech(part, true, capture), json);
    }
    if (!serviceKey || req.headers.get("Authorization") !== `Bearer ${serviceKey}`) {
      const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey!);
      const bearer = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
      const { data, error } = await admin.auth.getUser(bearer);
      if (error || !data.user) return json({ error: "Sign in to generate narration." }, 401);
    }
    return await elevenLabsSpeech(body, privateChapter);
  } catch (err) {
    console.error("generate-speech error:", err);
    return errJson("Something went wrong while generating the voiceover. Please try again.");
  }
});

async function elevenLabsSpeech(body: Record<string, unknown>, privateChapter: boolean, capture?: (bytes: Uint8Array, timings: NarrationWord[]) => Promise<Response>) {
  const key = Deno.env.get("ELEVENLABS_API_KEY");
  if (!key) return errJson("ElevenLabs is not configured. Add ELEVENLABS_API_KEY in Project Settings → Secrets.", true);
  const requested = typeof body.voice === "string" ? body.voice : defaultVoice;
  const explicitVoice = elevenVoicePattern.test(requested) && requested !== defaultVoice
    ? requested.slice("eleven_".length)
    : body.provider === "elevenlabs" && !/^(eleven_|stock_|[ab][fm]_)/.test(requested) ? requested : "";
  const voiceId = explicitVoice || Deno.env.get("ELEVENLABS_VOICE_ID") || "";
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(voiceId)) return errJson("Set ELEVENLABS_VOICE_ID to an available ElevenLabs voice ID, or select a voice.", true);
  const model = body.model_id ?? body.model ?? Deno.env.get("ELEVENLABS_MODEL_ID") ?? defaultSpeechModel;
  if (typeof model !== "string" || !/^eleven_[a-z0-9_]{1,60}$/.test(model)) return errJson("Invalid ElevenLabs model ID.", true);
  const text = body.text;
  if (typeof text !== "string" || !stripPerformanceTags(text)) return errJson("Please enter spoken text.", true);
  if (text.length > 10000) return errJson("Keep the script under 10,000 characters including performance cues.", true);
  if (body.output_format && !["mp3_44100_128", "wav_44100_16"].includes(String(body.output_format))) {
    return errJson("Choose mp3_44100_128 or wav_44100_16.", true);
  }
  const wav = body.output_format ? body.output_format === "wav_44100_16" : body.response_format === "wav";
  const format = wav ? "wav" : "mp3";
  const contentType = wav ? "audio/wav" : "audio/mpeg";
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  // Use the existing public narration bucket if the dedicated bucket hasn't been provisioned.
  let bucketName = "speech";
  if (!privateChapter) {
    const speech = await admin.storage.getBucket(bucketName);
    if (!speech.data?.public) {
      bucketName = "tts-audio";
      const existing = await admin.storage.getBucket(bucketName);
      if (!existing.data?.public) return errJson("Public narration storage is unavailable. Configure the speech bucket before generating audio.", true);
    }
  }
  const withTimestamps = body.word_timing === true && (!privateChapter || !!capture);
  let wordTimings: NarrationWord[] = [];
  let bytes: Uint8Array;
  try {
    const response = await guardedElevenLabsSpeech(
      () => requestElevenLabsSpeech(key, text, voiceId, model, wav, fetch, body.emotion, privateChapter ? 24000 : 44100, withTimestamps),
      {
        claim: async token => {
          const { data, error } = await admin.rpc("claim_elevenlabs_speech_slot", { p_token: token });
          if (error) throw new ElevenLabsConcurrencyError("The narration queue is unavailable. No speech request was sent; saved work is retained.");
          return typeof data === "number" ? data : null;
        },
        release: async (slot, token) => {
          const { error } = await admin.rpc("release_elevenlabs_speech_slot", { p_slot: slot, p_token: token });
          if (error) throw error;
        },
      },
    );
    if (!response.ok) {
      const details = await response.text().catch(() => "");
      console.error("ElevenLabs speech HTTP error:", response.status, details.slice(0, 500), { model, wav, withTimestamps, chars: text.length });
      return errJson(elevenLabsError(response.status), true);
    }
    let audio: Uint8Array;
    if (withTimestamps) {
      const data = await response.json();
      audio = Uint8Array.from(atob(data.audio_base64 ?? ""), char => char.charCodeAt(0));
      wordTimings = alignedWords(data.alignment);
      if (!wordTimings.length) wordTimings = alignedWords(data.normalized_alignment);
    } else audio = new Uint8Array(await response.arrayBuffer());
    if (!audio.length) {
      console.error("ElevenLabs returned empty audio", { model, wav, withTimestamps, chars: text.length });
      return errJson("ElevenLabs returned empty audio.");
    }
    bytes = wav ? wavFromPcm(audio, privateChapter ? 24000 : 44100) : audio;
  } catch (error) {
    if (error instanceof ElevenLabsConcurrencyError) return errJson(error.message, true);
    console.error("ElevenLabs speech request failed:", error instanceof Error ? `${error.name}: ${error.message}` : String(error), { model, wav, withTimestamps, chars: text.length });
    return errJson("Could not read audio from ElevenLabs. Please try again.");
  }
  if (capture) return capture(bytes, wordTimings);
  if (privateChapter) return new Response(Uint8Array.from(bytes).buffer, { headers: { "Content-Type": contentType } });
  const bucket = admin.storage.from(bucketName);
  const path = `${crypto.randomUUID()}.${format}`;
  const { error } = await bucket.upload(path, bytes, { contentType, upsert: false });
  if (error) {
    console.error("Speech bucket upload failed:", error.message);
    return errJson("ElevenLabs returned audio but it could not be saved to the speech bucket.");
  }
  return json({ status: "completed", audio_url: bucket.getPublicUrl(path).data.publicUrl,
    ...(wordTimings.length ? { wordTimings } : {}), characters: text.length, voice: `eleven_${voiceId}`, format, provider: "elevenlabs" });
}

async function listElevenLabsVoices() {
  if (voiceCatalog && voiceCatalog.expires > Date.now()) return json({ voices: voiceCatalog.voices });
  const key = Deno.env.get("ELEVENLABS_API_KEY");
  if (!key) return errJson("ElevenLabs voices are not configured yet.");
  const voices: CatalogVoice[] = [];
  let token: string | undefined;
  for (let page = 0; page < 5; page++) {
    const query = new URLSearchParams({ page_size: "100" });
    if (token) query.set("next_page_token", token);
    const response = await fetch(`https://api.elevenlabs.io/v2/voices?${query}`, {
      headers: { "xi-api-key": key }, signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      const details = await response.text();
      console.error("ElevenLabs voice catalog failed:", response.status, details.slice(0, 1500));
      const error = details.includes("voices_read")
        ? "Your ElevenLabs API key needs Voices Read permission to list available voices."
        : elevenLabsError(response.status);
      return json({ error, status: response.status });
    }
    const data = await response.json();
    for (const item of Array.isArray(data.voices) ? data.voices : []) {
      const id = `eleven_${item.voice_id ?? ""}`;
      if (!elevenVoicePattern.test(id) || voices.some(voice => voice.id === id)) continue;
      const gender = item.labels?.gender;
      voices.push({
        id, name: String(item.name || "Voice").slice(0, 80),
        gender: gender === "male" || gender === "female" ? gender : undefined,
        accent: String(item.labels?.accent ?? "").slice(0, 60),
        previewUrl: typeof item.preview_url === "string" && item.preview_url.startsWith("https://") ? item.preview_url : undefined,
      });
    }
    if (!data.has_more || typeof data.next_page_token !== "string") break;
    token = data.next_page_token;
  }
  // Keep every small catalog; larger catalogs share slots across both genders.
  const selected = voices.length <= 30 ? voices : [
    ...voices.filter(voice => voice.gender === "female").slice(0, 15),
    ...voices.filter(voice => voice.gender === "male").slice(0, 15),
  ];
  if (voices.length > 30) {
    const selectedIds = new Set(selected.map(voice => voice.id));
    selected.push(...voices.filter(voice => !selectedIds.has(voice.id)).slice(0, 30 - selected.length));
  }
  voiceCatalog = { expires: Date.now() + 5 * 60_000, voices: selected };
  return json({ voices: selected });
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Always return HTTP 200 with { error } so supabase.functions.invoke
// surfaces our friendly message instead of "non-2xx status code".
function errJson(message: string, retrySafe = false) {
  return json({ error: message, ...(retrySafe ? { retry_safe: true } : {}) }, 200);
}
