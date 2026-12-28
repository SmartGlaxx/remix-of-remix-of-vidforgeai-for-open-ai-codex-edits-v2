import { wavFromPcm } from "../../supabase/functions/generate-speech/elevenlabs";
import { splitSpeech, joinSpeechWavs } from "../../supabase/functions/_shared/speechBatch";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { expect, it, vi } from "vitest";
import { stitchEnvelope, STITCH_ENDPOINT } from "../../supabase/functions/_shared/stitchContract";
import { narrationCue } from "../../supabase/functions/_shared/narratedCuts";
import { continuityFades } from "../../supabase/functions/_shared/continuityTransition";

it("uses exactly the same explicit PyAI voice across chapters and never regenerates saved narration", async () => {
  const source = readFileSync("supabase/functions/_shared/filmPreparationRuntime.ts", "utf8")
    .replace(/^import .*;\n/gm, "").replace(/export /g, "");
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
  const saved = new Set<string>();
  const bucket = { info: async (path: string) => ({ data: saved.has(path) ? {} : null }),
    download: async () => ({ data: { arrayBuffer: async () => new ArrayBuffer(8) } }),
    upload: async (path: string) => { saved.add(path); return {}; } };
  const fetchMock = vi.fn(async () => new Response(new Uint8Array(8), { headers: { "Content-Type": "audio/wav" } }));
  const makeServices = new Function("admin", "backend", "serviceKey", "filmServices", "loadFilm", "recordedSeconds", "locateMovement", "drawFrame", "storyboardDigest", "fetch", "splitSpeech", "joinSpeechWavs", code + "\nreturn preparationServices;")(
    { storage: { from: () => bucket } }, "https://backend.test", "test-only", () => ({}), () => ({}), () => 4, vi.fn(), vi.fn(), vi.fn(), fetchMock, splitSpeech, joinSpeechWavs,
  );
  const services = makeServices("film", "owner");
  await services.narrate("First chapter", "owner/narration-film-0.wav", false);
  await services.narrate("Second chapter", "owner/narration-film-1.wav", false);
  await services.narrate("First chapter", "owner/narration-film-0.wav", true);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const bodies = fetchMock.mock.calls.map(call => JSON.parse((call as unknown as [string, RequestInit])[1].body as string));
  expect(bodies.map(body => body.voice)).toEqual(["eleven_default", "eleven_default"]);
  expect(bodies.map(body => body.private_chapter)).toEqual([true, true]);
});

it("removes native LTX voices from the actual narrated stitch request", async () => {
  const source = readFileSync("supabase/functions/_shared/filmRuntime.ts", "utf8")
    .replace(/^import .*;\n/gm, "").replace(/export /g, "");
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
  const query = { select() { return this; }, eq() { return this; },
    single: async () => ({ data: { owner_id: "owner", preparation: { narrated: true, continuity_transition: "fade_black" } } }),
    order: async () => ({ data: [{ index: 0, line: "One same voice.", direction: { narration_frames: 72 } },
      { index: 1, line: "Still the same voice.", direction: { narration_frames: 72, continuity_fallback: true } }] }) };
  const fetchMock = vi.fn(async () => Response.json({ id: "stitch-saved-clips" }));
  const services = new Function("Deno", "createClient", "STITCH_ENDPOINT", "stitchEnvelope", "narrationCue", "musicForAssembly", "continuityFades", "fetch", "AbortSignal", code + "\nreturn filmServices;")(
    { env: { get: () => "https://backend.test" } }, () => ({ from: () => query }), STITCH_ENDPOINT, stitchEnvelope, narrationCue, () => undefined, continuityFades, fetchMock, { timeout: () => undefined },
  )("film", "owner");
  const result = await services.stitch({ key: "chapter-0", indices: [0], state: "pending" },
    [{ url: "https://saved.test/clip.mp4", shot_index: 0 }], "https://saved.test/narrator.wav");
  expect(result).toEqual({ job_id: "stitch-saved-clips", state: "queued" });
  const request = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
  expect(request.input.params.preserve_clip_audio).toBe(false);
  expect(request.input.params.narrated_cuts).toBe(true);
  expect(request.input.params.voiceover_url).toBe("https://saved.test/narrator.wav");
  expect(request.input.params.video_clips[0].narration_frames).toBe(72);
  expect(request.input.params.video_clips[0].fade_out).toBe("black");
  await services.stitch({ key: "chapter-1", indices: [1], state: "pending" },
    [{ url: "https://saved.test/next.mp4", shot_index: 0 }], "https://saved.test/narrator.wav");
  const nextRequest = JSON.parse((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as string);
  expect(nextRequest.input.params.video_clips[0]).toMatchObject({ fade_in: "black", narration_frames: 72 });
});
it("submits Talking Person with the saved portrait and audio and polls the same lip-sync worker", async () => {
  const source = readFileSync("supabase/functions/_shared/filmRuntime.ts","utf8")
    .replace(/^import .*;\n/gm,"").replace(/export /g,"");
  const code = ts.transpile(source,{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None});
  const query = {select(){return this;},eq(){return this;},
    single:async()=>({data:{owner_id:"owner",image_path:"owner/portrait.png",preparation:{style:"talking",narrated:true}}}),
    order:async()=>({data:[]})};
  const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({id:"talk-job"}))
    .mockResolvedValueOnce(Response.json({status:"COMPLETED",output:{output:{url:"https://ipfs.filebase.io/ipfs/talking"}}}));
  const services = new Function("Deno","createClient","STITCH_ENDPOINT","stitchEnvelope","narrationCue","musicForAssembly","fetch","AbortSignal",code+"\nreturn filmServices;")(
    {env:{get:(key:string)=>key==="HALLO2_ENDPOINT_ID"?"talk-endpoint":"https://backend.test"}},
    ()=>({from:()=>query,storage:{from:()=>({createSignedUrl:async(path:string)=>({data:{signedUrl:`https://saved.test/${path}`}})})}}),
    STITCH_ENDPOINT,stitchEnvelope,narrationCue,()=>undefined,fetchMock,{timeout:()=>undefined},
  )("film","owner");
  const chapter={key:"chapter-0",indices:[0,1],state:"pending"};
  const audio="https://saved.test/voice.wav";
  expect(await services.stitch(chapter,[],audio)).toMatchObject({job_id:"talk-job",state:"queued"});
  expect(fetchMock.mock.calls[0][0]).toBe("https://api.runpod.ai/v2/talk-endpoint/run");
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).input).toMatchObject({image_url:"https://saved.test/owner/portrait.png",audio_url:audio});
  expect(await services.stitch({...chapter,job_id:"talk-job"},[],audio)).toMatchObject({state:"saving"});
  expect(fetchMock.mock.calls[1][0]).toBe("https://api.runpod.ai/v2/talk-endpoint/status/talk-job");
});
it("adds narrator audio to each scene and preserves that finished audio at chapter assembly", async () => {
  const source=readFileSync("supabase/functions/_shared/filmRuntime.ts","utf8").replace(/^import .*;\n/gm,"").replace(/export /g,"");
  const code=ts.transpile(source,{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None});
  const query={select(){return this;},eq(){return this;},
    single:async()=>({data:{owner_id:"owner",preparation:{style:"mixed",narrated:true,scene_narration:true}}}),
    order:async()=>({data:[{index:0,line:"One consistent narrator.",direction:{narration_frames:120,scene_audio:{path:"owner/voice.wav",seconds:5}}}]})};
  const fetchMock=vi.fn(async()=>Response.json({id:"existing-render"}));
  const services=new Function("Deno","createClient","STITCH_ENDPOINT","stitchEnvelope","narrationCue","musicForAssembly","continuityFades","fetch","AbortSignal",code+"\nreturn filmServices;")(
    {env:{get:()=>"https://backend.test"}},()=>({from:()=>query}),STITCH_ENDPOINT,stitchEnvelope,narrationCue,()=>undefined,continuityFades,fetchMock,{timeout:()=>undefined},
  )("film","owner");
  await services.stitch({key:"scene-original",indices:[0],state:"pending"},[{url:"https://saved.test/raw-ltx.mp4",shot_index:0}],"https://saved.test/narrator-segment.wav");
  await services.stitch({key:"chapter-0",indices:[0],state:"pending"},[{url:"https://saved.test/voiced-scene.mp4",shot_index:0}]);
  const requests=fetchMock.mock.calls.map(call=>JSON.parse((call as unknown as [string,RequestInit])[1].body as string).input.params);
  expect(requests[0]).toMatchObject({narrated_cuts:true,preserve_clip_audio:false,voiceover_url:"https://saved.test/narrator-segment.wav"});
  expect(requests[1].preserve_clip_audio).toBe(true);
  expect(requests[1]).not.toHaveProperty("voiceover_url");
  expect(requests[1]).not.toHaveProperty("narrated_cuts");
});

it("accepts Filebase and R2 outputs and matches custom storage hosts exactly", () => {
  const source = readFileSync("supabase/functions/_shared/filmRuntime.ts", "utf8")
    .replace(/^import .*;\n/gm, "").replace(/export /g, "");
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
  const loadHostCheck = new Function("Deno", "createClient", code + "\nreturn isOutputHost;");
  const check = (configured?: string) => loadHostCheck({
    env: { get: (name: string) => ({ SUPABASE_URL: "https://backend.test", STORAGE_PUBLIC_HOST: configured })[name] },
  }, () => ({}));
  const defaults = check();
  for (const host of ["ipfs.filebase.io", "old.s3.filebase.com", "pub-example.r2.dev", "replicate.delivery", "backend.test"]) {
    expect(defaults(host)).toBe(true);
  }
  expect(defaults("media.example.test")).toBe(false);
  const custom = check(" Media.Example.Test ");
  expect(custom("media.example.test")).toBe(true);
  expect(custom("media.example.test.other.test")).toBe(false);
  expect(custom("pub-example.r2.dev.other.test")).toBe(false);
});

it("splits long background chapter narration and reuses completed part recordings", async () => {
  const source = readFileSync("supabase/functions/_shared/filmPreparationRuntime.ts", "utf8")
    .replace(/^import .*;\n/gm, "").replace(/export /g, "");
  const code = ts.transpile(source, {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None});
  const files = new Map<string, Uint8Array>();
  const bucket = {info:async(path:string)=>({data:files.has(path)?{}:null}),
    download:async(path:string)=>({data:{arrayBuffer:async()=>files.get(path)!.buffer}}),
    upload:async(path:string,bytes:Uint8Array|ArrayBuffer)=>{files.set(path,new Uint8Array(bytes));return {};}};
  const fetchMock = vi.fn(async()=>new Response(wavFromPcm(new Uint8Array(48000)),{headers:{"Content-Type":"audio/wav"}}));
  const make = new Function("admin","backend","serviceKey","filmServices","loadFilm","recordedSeconds","locateMovement","drawFrame","storyboardDigest","fetch","splitSpeech","joinSpeechWavs",code+"\nreturn preparationServices;")(
    {storage:{from:()=>bucket}},"https://backend.test","test-only",()=>({}),()=>({}),()=>4,vi.fn(),vi.fn(),vi.fn(),fetchMock,splitSpeech,joinSpeechWavs);
  const services=make("film","owner");
  const text="A complete sentence. ".repeat(1100);
  await services.narrate(text,"owner/narration-film-0.wav",false,undefined,undefined,"eleven_Voice");
  const count=splitSpeech(text).length;
  expect(fetchMock).toHaveBeenCalledTimes(count);
  const bodies=fetchMock.mock.calls.map(call=>JSON.parse((call as unknown as [string,RequestInit])[1].body as string));
  expect(bodies.map(body=>body.text).join("")).toBe(text);
  expect(bodies.every(body=>body.text.length<=10000 && body.voice==="eleven_Voice")).toBe(true);
  files.delete("owner/narration-film-0.wav");
  await services.narrate(text,"owner/narration-film-0.wav",false);
  expect(fetchMock).toHaveBeenCalledTimes(count);
});
