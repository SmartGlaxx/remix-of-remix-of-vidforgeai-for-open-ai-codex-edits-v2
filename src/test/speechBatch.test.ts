import { Blob } from "node:buffer";
import { it, expect, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { defaultSpeechModel, splitSpeech, joinSpeechWavs } from "../../supabase/functions/_shared/speechBatch";
import { wavFromPcm } from "../../supabase/functions/generate-speech/elevenlabs";
import { speechBatchAction } from "../../supabase/functions/generate-speech/batches";

it("defaults to v4 and prefers a paragraph nearest the 10,000 character boundary", () => {
  expect(defaultSpeechModel).toBe("eleven_v4");
  const text = "Word ".repeat(1800) + "\n\n" + "Next sentence. ".repeat(1000);
  const parts = splitSpeech(text);
  expect(parts[0]).toHaveLength(9002);
  expect(parts.join("")).toBe(text);
  expect(parts.every(part => part.length <= 10_000)).toBe(true);
});
it("falls back to sentences and words without cutting performance cues or losing text", () => {
  for (const text of ["A sentence. ".repeat(2000), "word ".repeat(5000), "word ".repeat(1999) + "[deep breath] " + "word ".repeat(20)]) {
    const parts = splitSpeech(text);
    expect(parts.join("")).toBe(text);
    expect(parts.every(part => part.length <= 10_000)).toBe(true);
    expect(parts.every(part => (part.match(/\[/g)?.length ?? 0) === (part.match(/\]/g)?.length ?? 0))).toBe(true);
  }
  expect(() => splitSpeech("x".repeat(10001))).toThrow("too long");
  expect(splitSpeech("a".repeat(10000))).toHaveLength(1);
});
it("joins PCM samples in order with exact duration and a single valid WAV header", () => {
  const a = new Uint8Array(88200).fill(1), b = new Uint8Array(176400).fill(2);
  const result = joinSpeechWavs([wavFromPcm(a), wavFromPcm(b)]);
  expect(result.durations).toEqual([1, 2]);
  expect(result.bytes.slice(44, 44 + a.length)).toEqual(a);
  expect(result.bytes.slice(44 + a.length)).toEqual(b);
  expect(new DataView(result.bytes.buffer).getUint32(40, true)).toBe(a.length + b.length);
  expect(() => joinSpeechWavs([wavFromPcm(a), wavFromPcm(b, 24000)])).toThrow("different formats");
});

function fixture() {
  vi.stubGlobal("crypto", webcrypto);
  const files = new Map<string, Blob>();
  const bucket = {
    download: vi.fn(async (path: string) => files.has(path) ? { data: files.get(path) } : { error: { statusCode: "404" } }),
    upload: vi.fn(async (path: string, bytes: any, options: any) => {
      if (files.has(path) && !options.upsert) return { error: { statusCode: "409" } };
      files.set(path, new Blob([bytes])); return {};
    }),
    remove: vi.fn(async (paths: string[]) => { paths.forEach(path => files.delete(path)); return {}; }),
    getPublicUrl: (path: string) => ({ data: { publicUrl: "https://audio.test/" + path } }),
  };
  const admin = { storage: { from: () => bucket, getBucket: async () => ({ data: { public: true } }) } };
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
  const generate = vi.fn(async (_body: any, capture: any) => capture(wavFromPcm(new Uint8Array(88200)), [{ word: "Hello", start: 0, end: .5 }]));
  const request = (body: unknown, owner = "owner") => speechBatchAction(body, owner, admin, generate, json);
  return { files, bucket, generate, request };
}
it("checkpoints paid parts, reuses them and joins with shifted word timings", async () => {
  const f = fixture();
  const base = { action: "batch_part", batch_id: "a".repeat(64), text: "Hello.", voice: "eleven_Voice", word_timing: true };
  const one = await (await f.request({ ...base, batch_index: 0 })).json();
  const two = await (await f.request({ ...base, batch_index: 1 })).json();
  await f.request({ ...base, batch_index: 0 });
  expect(f.generate).toHaveBeenCalledTimes(2);
  expect(f.generate.mock.calls[0][0].model_id).toBe("eleven_v4");
  const result = await (await f.request({ action: "assemble", batch_id: base.batch_id, part_keys: [one.part_key, two.part_key] })).json();
  expect(result.format).toBe("wav");
  expect(result.wordTimings).toEqual([{ word: "Hello", start: 0, end: .5 }, { word: "Hello", start: 1, end: 1.5 }]);
  expect(result.characters).toBe(12);
  const again = await (await f.request({ action: "assemble", batch_id: base.batch_id, part_keys: [one.part_key, two.part_key] })).json();
  expect(again.audio_url).toBe(result.audio_url);
  const wrongOwner = await (await f.request({ action: "assemble", batch_id: base.batch_id, part_keys: [one.part_key, two.part_key] }, "other")).json();
  expect(wrongOwner.error).toContain("missing");
});
it("never resubmits an uncertain paid part or accepts foreign URLs", async () => {
  const f = fixture();
  f.generate.mockRejectedValueOnce(new Error("disconnected"));
  const body = { action: "batch_part", batch_id: "a".repeat(64), batch_index: 0, text: "Hello.", voice: "eleven_Voice" };
  await expect(f.request(body)).rejects.toThrow("disconnected");
  const result = await (await f.request(body)).json();
  expect(result.error).toContain("unconfirmed paid request");
  expect(f.generate).toHaveBeenCalledOnce();
  expect((await f.request({ action: "assemble", batch_id: body.batch_id, part_keys: ["https://private.test", "../other"] })).status).toBe(400);
});

it("releases only definitively uncharged failures for a safe manual retry", async () => {
  const f = fixture();
  f.generate.mockResolvedValueOnce(new Response(JSON.stringify({error:"Queue unavailable", retry_safe:true})));
  const body = {action:"batch_part",batch_id:"a".repeat(64),batch_index:0,text:"Hello.",voice:"eleven_Voice"};
  await f.request(body);
  expect(f.bucket.remove).toHaveBeenCalledOnce();
  expect((await (await f.request(body)).json()).part_key).toBeTruthy();
  expect(f.generate).toHaveBeenCalledTimes(2);
});
