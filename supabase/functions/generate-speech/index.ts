import { elevenLabsError, requestElevenLabsSpeech, wavFromPcm } from "./elevenlabs.ts";
import { stripPerformanceTags } from "../_shared/narrationPerformance.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";

import { narrationEmotions } from "../_shared/narrationEmotion.ts";
import { requestPyaiSpeech } from "./pyai.ts";

type CatalogVoice = { id: string; name: string; gender: "male" | "female"; accent: string; emotions?: string[] };
let voiceCatalog: { expires: number; voices: CatalogVoice[] } | null = null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    if (body?.action === "list_voices") return await listPyaiVoices();
    if (body?.job_id || body?.endpoint_id) return errJson("Legacy speech jobs are paused. Confirm a new PyAI voiceover before retrying.");
    const voice = typeof body?.voice === "string" && /^stock_[a-z0-9_]{1,80}$/.test(body.voice)
      ? body.voice : "stock_ava_en_us";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const privateChapter = body?.private_chapter === true && !!serviceKey &&
      req.headers.get("Authorization") === `Bearer ${serviceKey}`;
    if (body?.provider === "elevenlabs" || (typeof body?.voice === "string" && body.voice.startsWith("eleven_"))) {
      return await elevenLabsSpeech(body, privateChapter);
    }
    return await pyaiSpeech(typeof body?.text === "string" ? stripPerformanceTags(body.text) : body?.text, voice, body?.response_format === "wav" ? "wav" : "mp3", privateChapter, body?.emotion);
  } catch (err) {
    console.error("generate-speech error:", err);
    return errJson("Something went wrong while generating the voiceover. Please try again.");
  }
});

async function elevenLabsSpeech(body: Record<string, unknown>, privateChapter: boolean) {
  const key = Deno.env.get("ELEVENLABS_API_KEY");
  if (!key) return errJson("ElevenLabs is not configured. Add ELEVENLABS_API_KEY in Project Settings → Secrets.");
  const voiceId = (typeof body.voice === "string" ? body.voice.replace(/^eleven_/, "") : Deno.env.get("ELEVENLABS_VOICE_ID")) ?? "";
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(voiceId)) return errJson("Supply an ElevenLabs voice ID or configure ELEVENLABS_VOICE_ID.");
  const model = body.model_id ?? body.model ?? Deno.env.get("ELEVENLABS_MODEL_ID") ?? "eleven_v3";
  if (typeof model !== "string" || !/^eleven_[a-z0-9_]{1,60}$/.test(model)) return errJson("Invalid ElevenLabs model ID.");
  const text = body.text;
  if (typeof text !== "string" || !stripPerformanceTags(text)) return errJson("Please enter spoken text.");
  if (text.length > 10000) return errJson("Keep the script under 10,000 characters including performance cues.");
  if (body.output_format && !["mp3_44100_128", "wav_44100_16"].includes(String(body.output_format))) {
    return errJson("Choose mp3_44100_128 or wav_44100_16.");
  }
  const wav = body.output_format ? body.output_format === "wav_44100_16" : body.response_format === "wav";
  const format = wav ? "wav" : "mp3";
  const contentType = wav ? "audio/wav" : "audio/mpeg";
  let bytes: Uint8Array;
  try {
    const response = await requestElevenLabsSpeech(key, text, voiceId, model, wav);
    if (!response.ok) return errJson(elevenLabsError(response.status));
    const audio = new Uint8Array(await response.arrayBuffer());
    if (!audio.length) return errJson("ElevenLabs returned empty audio.");
    bytes = wav ? wavFromPcm(audio) : audio;
  } catch {
    return errJson("Could not read audio from ElevenLabs. Please try again.");
  }
  if (privateChapter) return new Response(Uint8Array.from(bytes).buffer, { headers: { "Content-Type": contentType } });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const bucket = admin.storage.from("speech");
  const path = `${crypto.randomUUID()}.${format}`;
  const { error } = await bucket.upload(path, bytes, { contentType, upsert: false });
  if (error) return errJson("ElevenLabs returned audio but it could not be saved to the speech bucket.");
  return json({ status: "completed", audio_url: bucket.getPublicUrl(path).data.publicUrl,
    characters: text.length, voice: `eleven_${voiceId}`, format, provider: "elevenlabs" });
}

async function listPyaiVoices() {
  if (voiceCatalog && voiceCatalog.expires > Date.now()) return json({voices:voiceCatalog.voices});
  const key = Deno.env.get("PYAI_API_KEY");
  if (!key) return errJson("PyAI voices are not configured yet.");
  const response = await fetch("https://api.pyai.com/v1/voices?language=en&source=stock", {
    headers: {Authorization:`Bearer ${key}`}, signal:AbortSignal.timeout(10000),
  });
  if (!response.ok) return errJson("PyAI's voice catalog is temporarily unavailable.");
  const data = await response.json().catch(() => ({}));
  const voices = (Array.isArray(data?.data) ? data.data : [])
    .filter((item: any) => typeof item.voice_id === "string" && /^stock_[a-z0-9_]+$/.test(item.voice_id)
      && Array.isArray(item.available_on) && item.available_on.includes("speak")
      && /^(m|f|male|female)$/i.test(String(item.gender)))
    .map((item: any): CatalogVoice => ({
      id:item.voice_id, name:String(item.name || item.voice_id).slice(0,80),
      gender:/^m/i.test(item.gender) ? "male" : "female",
      accent:String(item.accent || item.region || "English").slice(0,60),
      emotions: Array.isArray(item.speak_emotions) ? narrationEmotions.filter(emotion => item.speak_emotions.includes(emotion)) : undefined,
    }));
  const women=voices.filter((voice:CatalogVoice)=>voice.gender==="female");
  const men=voices.filter((voice:CatalogVoice)=>voice.gender==="male");
  const priority = (voice: CatalogVoice) => Number(voice.id === "stock_ava_en_us") * 10
    + (voice.emotions?.filter(emotion => emotion !== "neutral").length ?? 0);
  const preferred = (voices: CatalogVoice[]) => voices.sort((a,b) => priority(b) - priority(a)).slice(0,5);
  const selected=[...preferred(women),...preferred(men)];
  if (selected.length < 10) return errJson("PyAI returned fewer than ten English voices. Please try again later.");
  voiceCatalog={expires:Date.now()+30*60_000,voices:selected};
  return json({voices:selected});
}

async function pyaiSpeech(text: unknown, voice: string, format: "mp3" | "wav", privateChapter: boolean, emotion: unknown) {
  const key = Deno.env.get("PYAI_API_KEY");
  if (!key) return errJson("PyAI voice isn't set up yet. Add PYAI_API_KEY in Project Settings → Secrets.");
  if (typeof text !== "string" || !text.trim()) return errJson("Please enter some text to turn into a voiceover.");
  if (text.length > 10000) return errJson("That script is too long. Please keep it under 10,000 characters.");
  const resp = await requestPyaiSpeech(key, text, voice, format, emotion);
  if (!resp.ok) {
    console.error("PyAI error:", resp.status, (await resp.text()).slice(0, 500));
    return errJson(resp.status === 401 || resp.status === 403 ? "PyAI rejected the API key. Check PYAI_API_KEY in Project Settings → Secrets." : "PyAI voice generation failed. Please try again.");
  }
  if (privateChapter) return new Response(resp.body, { headers: { "Content-Type": format === "wav" ? "audio/wav" : "audio/mpeg" } });
  const bytes = new Uint8Array(await resp.arrayBuffer());
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const path = `${crypto.randomUUID()}.${format}`;
  const { error } = await admin.storage.from("tts-audio").upload(path, bytes, { contentType: format === "wav" ? "audio/wav" : "audio/mpeg", upsert: false });
  if (error) return errJson("Voice generation succeeded but audio couldn't be saved. Please try again.");
  const { data: pub } = admin.storage.from("tts-audio").getPublicUrl(path);
  return json({ status: "completed", audio_url: pub.publicUrl, source_url: null, characters: text.length, voice, format, provider: "pyai" });
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Always return HTTP 200 with { error } so supabase.functions.invoke
// surfaces our friendly message instead of "non-2xx status code".
function errJson(message: string) {
  return json({ error: message }, 200);
}
