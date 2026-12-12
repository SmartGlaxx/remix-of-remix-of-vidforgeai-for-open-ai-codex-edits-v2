import { readFileSync } from "node:fs";
import ts from "typescript";
import { afterEach, expect, it, vi } from "vitest";
import { narrationEmotions } from "../../supabase/functions/_shared/narrationEmotion";
import { requestPyaiSpeech } from "../../supabase/functions/generate-speech/pyai";

const source = readFileSync("supabase/functions/generate-speech/index.ts", "utf8").replace(/^import .*;\n/gm, "");
const compiled = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
const wav = () => new Response(new Uint8Array([82,73,70,70]), { headers: { "Content-Type": "audio/wav" } });
const rejection = (code: string, status = 400) => Response.json({ error: { code } }, { status });

function speechHandler(send: typeof fetch) {
  let handler!: (request: Request) => Promise<Response>;
  const admin = { storage:{ from:() => ({ upload:async () => ({}), getPublicUrl: () => ({data:{publicUrl:"https://saved.test/narration.mp3"}}) }) } };
  new Function("Deno","corsHeaders","createClient","narrationEmotions","requestPyaiSpeech","fetch",compiled)(
    {env:{get:(key:string) => key === "SUPABASE_SERVICE_ROLE_KEY" ? "service-test" : "fixture"}, serve:(fn:typeof handler)=>{handler=fn;}},
    {}, () => admin, narrationEmotions,
    (key:string,text:string,voice:string,format:"mp3"|"wav",emotion:unknown) => requestPyaiSpeech(key,text,voice,format,emotion,send),
    send,
  );
  return (body:Record<string,unknown>) => handler(new Request("https://backend.test/generate-speech", {method:"POST",
    headers:{Authorization:"Bearer service-test"},body:JSON.stringify(body),
  }));
}

const stock = { voice:"stock_ava_en_us", text:"[laughs] What happened? [pause]", private_chapter:true, response_format:"wav" };

afterEach(() => vi.restoreAllMocks());

it.each(narrationEmotions)("delivers %s through the actual generate-speech handler", async emotion => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => wav());
  const response = await speechHandler(send)({ ...stock, emotion, speed: 1.2, intensity: 2, temperature: 1, seed: 17 });
  expect(response.headers.get("content-type")).toBe("audio/wav");
  expect(send).toHaveBeenCalledOnce();
  const [url, init] = send.mock.calls[0];
  expect(url).toBe("https://api.pyai.com/v1/audio/speech");
  expect(JSON.parse(String(init?.body))).toEqual({
    input:"What happened?", model:"pyai-speak", voice:stock.voice, response_format:"wav", stream:false, emotion,
  });
});

it("maps an invalid emotion to neutral before sending it", async () => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => wav());
  expect((await speechHandler(send)({ ...stock, emotion:"ecstatic" })).ok).toBe(true);
  expect(JSON.parse(String(send.mock.calls[0][1]?.body)).emotion).toBe("neutral");
});

it.each([["unsupported_parameter",400],["invalid_emotion",400],["emotion_unavailable",503]])(
  "keeps the same voice and retries once without direction after %s", async (code,status) => {
    vi.spyOn(console,"warn").mockImplementation(() => {});
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(rejection(code,status)).mockResolvedValueOnce(wav());
    const response = await speechHandler(send)({ ...stock, emotion:"fearful" });
    expect(response.headers.get("content-type")).toBe("audio/wav");
    expect(send.mock.calls.map(call => JSON.parse(String(call[1]?.body)))).toEqual([
      {model:"pyai-speak",input:"What happened?",voice:stock.voice,response_format:"wav",stream:false,emotion:"fearful"},
      {model:"pyai-speak",input:"What happened?",voice:stock.voice,response_format:"wav",stream:false},
    ]);
  },
);

it("does not retry unrelated provider errors", async () => {
  vi.spyOn(console,"error").mockImplementation(() => {});
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(rejection("invalid_voice"));
  expect(await (await speechHandler(send)({ ...stock, emotion:"fearful" })).json()).toHaveProperty("error");
  expect(send).toHaveBeenCalledOnce();
});

it.each(["af_heart","am_adam","bf_emma","bm_george"])("ignores emotion for Kokoro voice %s", async voice => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id:"kokoro" }))
    .mockResolvedValueOnce(Response.json({ status:"COMPLETED", output:{ audio_base64:"UklGRg==" } }));
  const response = await speechHandler(send)({ voice, text:"One spoken sentence.", emotion:"angry", speed:1.2 });
  expect((await response.json()).status).toBe("completed");
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toEqual({
    input:{voice,text:"One spoken sentence.",speed:1.2,response_format:"mp3"},
  });
});
