import { z } from "npm:zod@3";
import { defaultSpeechModel, joinSpeechWavs, speechBatchCharacters } from "../_shared/speechBatch.ts";
import type { NarrationWord } from "../_shared/whiteboardCues.ts";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("batch_part"), batch_id: hash, batch_index: z.number().int().min(0).max(9999), text: z.string().min(1).max(speechBatchCharacters), voice: z.string().max(100), emotion: z.string().max(40).optional(), word_timing: z.boolean().optional() }),
  z.object({ action: z.literal("assemble"), batch_id: hash, part_keys: z.array(z.string().regex(/^\d{1,4}-[a-f0-9]{64}$/)).min(2).max(10000) }),
]);

type Capture = (bytes: Uint8Array, timings: NarrationWord[]) => Promise<Response>;
type Generate = (body: Record<string, unknown>, capture: Capture) => Promise<Response>;

/** Caller identity is verified by the entrypoint; paths never come from arbitrary URLs. */
export async function speechBatchAction(body: unknown, owner: string, admin: any, generate: Generate, json: (value: unknown, status?: number) => Response) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const flat = parsed.error.flatten();
    const detail = [
      ...flat.formErrors,
      ...Object.entries(flat.fieldErrors).flatMap(([field, msgs]) => (msgs ?? []).map((m) => `${field}: ${m}`)),
    ].join("; ");
    return json({ error: detail ? `Invalid narration batch (${detail}).` : "Invalid narration batch." }, 400);
  }
  const b = parsed.data;
  const bucket = admin.storage.from("film-media");
  const prefix = `${owner}/speech-batches/${b.batch_id}/`;
  const read = async (path: string) => {
    const result = await bucket.download(path);
    if (result.error && !["404", "400"].includes(String(result.error.statusCode ?? result.error.status))) throw new Error("Saved narration could not be checked; no new speech was requested.");
    return result.data;
  };
  if (b.action === "batch_part") {
    const identity = JSON.stringify([b.text, b.voice, b.emotion, b.word_timing, defaultSpeechModel]);
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity))), byte => byte.toString(16).padStart(2, "0")).join("");
    const key = `${b.batch_index}-${digest}`;
    const base = prefix + key;
    const saved = await read(base + ".json");
    if (saved) return json(JSON.parse(await saved.text()));
    if (await read(base + ".pending")) return json({ error: "This narration part has an unconfirmed paid request. Completed parts are saved; do not regenerate this part until its outcome is confirmed." });
    const intent = await bucket.upload(base + ".pending", new TextEncoder().encode("pending"), { contentType: "text/plain", upsert: false });
    if (intent.error) return json({ error: "This narration part is already running or could not be reserved. No new speech was requested." });
    let captured = false;
    const response = await generate({ text: b.text, voice: b.voice, emotion: b.emotion, model_id: defaultSpeechModel, response_format: "wav", word_timing: b.word_timing }, async (bytes, wordTimings) => {
      captured = true;
      const stored = await bucket.upload(base + ".wav", bytes, { contentType: "audio/wav", upsert: false });
      if (stored.error) return json({ error: "Audio was generated but saving failed. Do not regenerate this part." });
      const result = { part_key: key, wordTimings, characters: b.text.length, voice: b.voice, model: defaultSpeechModel };
      const checkpoint = await bucket.upload(base + ".json", new TextEncoder().encode(JSON.stringify(result)), { contentType: "text/plain", upsert: false });
      if (checkpoint.error) return json({ error: "Audio is saved but its checkpoint failed. Do not regenerate this part." });
      return json(result);
    });
    if (!captured) {
      const result = await response.clone().json().catch(() => null);
      if (result?.retry_safe === true) await bucket.remove([base + ".pending"]);
    }
    return response;
  }
  const audio: Uint8Array[] = [], records: { wordTimings: NarrationWord[]; characters: number; voice: string }[] = [];
  for (const [index, key] of b.part_keys.entries()) {
    if (!key.startsWith(`${index}-`)) return json({ error: "Narration parts are not in order." }, 400);
    const record = await read(prefix + key + ".json");
    const wav = await read(prefix + key + ".wav");
    if (!record || !wav) return json({ error: "A saved narration part is missing. Completed parts are retained." });
    records.push(JSON.parse(await record.text())); audio.push(new Uint8Array(await wav.arrayBuffer()));
  }
  const { bytes, durations } = joinSpeechWavs(audio);
  let offset = 0;
  const wordTimings = records.flatMap((record, index) => {
    const result = (record.wordTimings ?? []).map(word => ({ ...word, start: word.start + offset, end: word.end + offset }));
    offset += durations[index]; return result;
  });
  // Same public narration destination used by existing single-part generations.
  const speech = await admin.storage.getBucket("speech");
  const name = speech.data?.public ? "speech" : "tts-audio";
  if (name === "tts-audio" && !(await admin.storage.getBucket(name)).data?.public) return json({ error: "Narration storage is unavailable. All parts are saved." });
  const outputDigest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(b.part_keys.join(",")))), byte => byte.toString(16).padStart(2, "0")).join("");
  const path = `${owner}/batches/${outputDigest}.wav`;
  const output = admin.storage.from(name);
  const stored = await output.upload(path, bytes, { contentType: "audio/wav", upsert: false });
  if (stored.error && !["409", "Duplicate"].includes(String(stored.error.statusCode ?? stored.error.error))) return json({ error: "Could not save the assembled narration. All parts are saved." });
  return json({ status: "completed", audio_url: output.getPublicUrl(path).data.publicUrl, format: "wav", provider: "elevenlabs", model: defaultSpeechModel, characters: records.reduce((sum, r) => sum + r.characters, 0), wordTimings });
}
