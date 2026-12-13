import { stripPerformanceTags } from "../../supabase/functions/_shared/narrationPerformance";
import { defaultVoice, elevenVoicePattern } from "../../supabase/functions/_shared/narrationVoice";
import { elevenLabsError, requestElevenLabsSpeech, wavFromPcm } from "../../supabase/functions/generate-speech/elevenlabs";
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

function install(send: typeof fetch, publicBucket = "speech") {
  let handler!: (request: Request) => Promise<Response>;
  const storage = {
    getBucket: vi.fn(async name => ({ data: { public: name === publicBucket } })),
    from: vi.fn(() => ({ upload: async () => ({}), getPublicUrl: () => ({ data: { publicUrl: "https://saved.test/narration.mp3" } }) })),
  };
  new Function("elevenLabsError", "requestElevenLabsSpeech", "wavFromPcm", "stripPerformanceTags",
    "defaultVoice", "elevenVoicePattern", "Deno", "corsHeaders", "createClient", "fetch", compiled)(
    elevenLabsError, requestElevenLabsSpeech, wavFromPcm, stripPerformanceTags, defaultVoice, elevenVoicePattern,
    { env: { get: (key: string) => ({ SUPABASE_SERVICE_ROLE_KEY: "service-test", ELEVENLABS_VOICE_ID: "Default123", ELEVENLABS_API_KEY: "mock" })[key] },
      serve: (fn: typeof handler) => { handler = fn; } },
    {}, () => ({ storage }), send,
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

it("uses the selected ElevenLabs voice for new scenes and reuses saved narration", async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("audio"));
  const { speak } = install(send);
  const scenes = [{ line: "An example.", image: "saved", direction: { voice: "af_heart", emotion: "happy" } }];
  const speech = async (part: typeof scenes[number]) => (await speak(speechRequest({ voice: "eleven_Voice123" }, part))).json();
  const prepare = () => prepareSceneAssets({ scenes, speech, save: vi.fn(), image: vi.fn(), wait: vi.fn(), comic: false,
    operation: async (_label: string, run: () => Promise<void>) => run() });
  await prepare();
  await prepare();
  expect(scenes[0]).toHaveProperty("audio", "https://saved.test/narration.mp3");
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0]).toContain("/Voice123?");
  expect(() => speechRequest({}, { job_id: "old" })).toThrow(/paused/);
});
