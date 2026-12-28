import { stripPerformanceTags } from "../../supabase/functions/_shared/narrationPerformance";
import { alignedWords } from "../../supabase/functions/_shared/whiteboardCues";
import { defaultVoice, elevenVoicePattern } from "../../supabase/functions/_shared/narrationVoice";
import { defaultSpeechModel } from "../../supabase/functions/_shared/speechBatch";
import { elevenLabsError, requestElevenLabsSpeech, wavFromPcm } from "../../supabase/functions/generate-speech/elevenlabs";
import { speechBatchAction } from "../../supabase/functions/generate-speech/batches";
import { ElevenLabsConcurrencyError, guardedElevenLabsSpeech } from "../../supabase/functions/generate-speech/elevenlabsConcurrency";
import { prepareSceneAssets, speechRequest } from "../../explainer-worker/sceneAssets.mjs";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const compiled = ts.transpile(
  readFileSync("supabase/functions/generate-speech/index.ts", "utf8").replace(/^import .*;\n/gm, ""),
  { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
);
beforeEach(() => vi.stubGlobal("AbortSignal", { timeout: () => new AbortController().signal }));
afterEach(() => vi.unstubAllGlobals());

function install(send: typeof fetch, publicBucket = "speech", queueError = false) {
  let handler!: (request: Request) => Promise<Response>;
  const storage = {
    getBucket: vi.fn(async name => ({ data: { public: name === publicBucket } })),
    from: vi.fn(() => ({ upload: async () => ({}), getPublicUrl: () => ({ data: { publicUrl: "https://saved.test/narration.mp3" } }) })),
  };
  new Function("elevenLabsError", "requestElevenLabsSpeech", "wavFromPcm", "stripPerformanceTags",
    "alignedWords", "defaultVoice", "elevenVoicePattern", "defaultSpeechModel", "speechBatchAction", "guardedElevenLabsSpeech", "ElevenLabsConcurrencyError", "Deno", "corsHeaders", "createClient", "fetch", compiled)(
    elevenLabsError, requestElevenLabsSpeech, wavFromPcm, stripPerformanceTags, alignedWords, defaultVoice, elevenVoicePattern,
    defaultSpeechModel, speechBatchAction, guardedElevenLabsSpeech, ElevenLabsConcurrencyError,
    { env: { get: (key: string) => ({ SUPABASE_SERVICE_ROLE_KEY: "service-test", ELEVENLABS_VOICE_ID: "Default123", ELEVENLABS_API_KEY: "mock" })[key] },
      serve: (fn: typeof handler) => { handler = fn; } },
    {}, () => ({ auth: { getUser: async () => ({ data: { user: { id: "user-test" } }, error: null }) }, storage, rpc: async (name: string) => queueError && name === "claim_elevenlabs_speech_slot"
      ? { data: null, error: new Error("queue unavailable") }
      : { data: name === "claim_elevenlabs_speech_slot" ? 0 : true, error: null } }), send,
  );
  const speak = (body: Record<string, unknown>) => handler(new Request("https://backend.test/generate-speech", {
    method: "POST", headers: { Authorization: "Bearer service-test" }, body: JSON.stringify(body),
  }));
  return { speak, storage };
}

it.each([undefined, "eleven_default", "stock_ava_en_us", "af_heart"])("uses ElevenLabs for default or legacy voice %s", async voice => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response("audio"));
  const { speak } = install(send);
  const response = await speak({ text: "A new story.", voice, emotion: "happy" });
  expect(await response.json()).toMatchObject({ status: "completed", voice: "eleven_Default123", provider: "elevenlabs" });
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0]).toBe("https://api.elevenlabs.io/v1/text-to-speech/Default123?output_format=mp3_44100_128");
  expect(JSON.parse(String(send.mock.calls[0][1]?.body)).text).toBe("[happy] A new story.");
});

it("keeps an explicitly selected voice and returns private chapter WAV without public storage", async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(new Uint8Array([1, 2])));
  const { speak, storage } = install(send, "");
  const response = await speak({ voice: "eleven_Voice123", text: "[sighs] It happened.", private_chapter: true, response_format: "wav" });
  expect(response.headers.get("content-type")).toBe("audio/wav");
  expect(send.mock.calls[0][0]).toContain("/Voice123?output_format=pcm_24000");
  expect(new DataView(await response.arrayBuffer()).getUint32(24, true)).toBe(24000);
  expect(storage.getBucket).not.toHaveBeenCalled();
});

it("uses existing public narration storage when the dedicated bucket is unavailable", async () => {
  const { speak, storage } = install(vi.fn<typeof fetch>().mockResolvedValue(new Response("audio")), "tts-audio");
  expect(await (await speak({ text: "A new story." })).json()).toHaveProperty("status", "completed");
  expect(storage.from).toHaveBeenCalledWith("tts-audio");
});

it("does not spend credits when public storage is unavailable or an old attempt is uncertain", async () => {
  const send = vi.fn<typeof fetch>();
  const { speak } = install(send, "");
  expect((await (await speak({ text: "A new story." })).json()).error).toMatch(/storage/);
  expect((await (await speak({ job_id: "old" })).json()).error).toMatch(/paused/);
  expect(send).not.toHaveBeenCalled();
});

it("does not contact ElevenLabs when the shared narration queue is unavailable", async () => {
  const send = vi.fn<typeof fetch>();
  const { speak } = install(send, "speech", true);
  expect((await (await speak({ text: "A new story." })).json()).error).toMatch(/queue is unavailable/);
  expect(send).not.toHaveBeenCalled();
});

it("lists the available ElevenLabs voices for both voice pickers", async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    voices: [{ voice_id: "Voice123", name: "Narrator", labels: { gender: "male" }, preview_url: "https://saved.test/preview.mp3" }],
  }));
  const { speak } = install(send);
  expect(await (await speak({ action: "list_voices" })).json()).toEqual({
    voices: [{ id: "eleven_Voice123", name: "Narrator", gender: "male", accent: "", previewUrl: "https://saved.test/preview.mp3" }],
  });
  expect(send.mock.calls[0][0]).toBe("https://api.elevenlabs.io/v2/voices?page_size=100");
});

it.each([
  { female: 25, male: 25, unknown: 0, expectedFemale: 15, expectedMale: 15, total: 30 },
  { female: 4, male: 40, unknown: 0, expectedFemale: 4, expectedMale: 26, total: 30 },
  { female: 40, male: 3, unknown: 0, expectedFemale: 27, expectedMale: 3, total: 30 },
  { female: 5, male: 5, unknown: 25, expectedFemale: 5, expectedMale: 5, total: 30 },
  { female: 8, male: 7, unknown: 2, expectedFemale: 8, expectedMale: 7, total: 17 },
])("caps and balances an account catalog: $female female / $male male / $unknown unlabeled", async config => {
  const voices = ["female", "male", "unknown"].flatMap(gender =>
    Array.from({ length: config[gender] }, (_, index) => ({
      voice_id: `${gender}${index}`, name: `${gender} ${index}`, labels: { gender },
    })));
  const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ voices }));
  const { speak } = install(send);
  const result = (await (await speak({ action: "list_voices" })).json()).voices;
  expect(result).toHaveLength(config.total);
  expect(result.filter(voice => voice.gender === "female")).toHaveLength(config.expectedFemale);
  expect(result.filter(voice => voice.gender === "male")).toHaveLength(config.expectedMale);
  expect(new Set(result.map(voice => voice.id)).size).toBe(config.total);
  expect(result.every(voice => voices.some(item => `eleven_${item.voice_id}` === voice.id))).toBe(true);
});

it("reports the account's missing voice-list permission without synthesizing audio", async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    detail: { message: "The API key is missing voices_read permission." },
  }, { status: 401 }));
  const { speak } = install(send);
  expect(await (await speak({ action: "list_voices" })).json()).toEqual({
    error: "Your ElevenLabs API key needs Voices Read permission to list available voices.", status: 401,
  });
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0]).toContain("/v2/voices?");
});

it("uses the selected ElevenLabs voice for new scenes and reuses saved narration", async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("audio"));
  const { speak } = install(send);
  const scenes = [{ line: "An example.", image: "saved", direction: { voice: "af_heart", emotion: "happy" } }];
  const speech = async (part: typeof scenes[number]) => (await speak(speechRequest({ voice: "eleven_Voice123" }, part))).json();
  const prepare = () => prepareSceneAssets({ scenes, speech, saveScene: vi.fn(), image: vi.fn(), wait: vi.fn(), comic: false,
    operation: async (_label: string, run: () => Promise<void>) => run() });
  await prepare();
  await prepare();
  expect(scenes[0]).toHaveProperty("audio", "https://saved.test/narration.mp3");
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0]).toContain("/Voice123?");
  expect(() => speechRequest({}, { job_id: "old" })).toThrow(/paused/);
});

it("saves whiteboard audio and publishes word alignment from the same request", async () => {
  const characters = [..."A pen"];
  const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    audio_base64: btoa("audio"), alignment: {
      characters, character_start_times_seconds: characters.map((_, i) => i / 10),
      character_end_times_seconds: characters.map((_, i) => (i + 1) / 10),
    },
  }));
  const { speak } = install(send);
  const reply = await (await speak(speechRequest({ format: "whiteboard" }, { line: "A pen" }))).json();
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0]).toContain("/with-timestamps");
  expect(reply).toMatchObject({
    audio_url: "https://saved.test/narration.mp3",
    wordTimings: [{ word: "A", start: 0, end: .1 }, { word: "pen", start: .2, end: .5 }],
  });
});
