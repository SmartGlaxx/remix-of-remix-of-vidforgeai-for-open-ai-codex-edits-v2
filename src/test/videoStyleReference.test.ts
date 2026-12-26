import { readFileSync } from "node:fs";
import { expect, it, vi, afterEach } from "vitest";
import ts from "typescript";
import { whiteboardStyles } from "../../supabase/functions/_shared/whiteboardStyles.mjs";
import { animationVideoTypes, storyPictureStyle, type AnimationVideoType } from "../../supabase/functions/_shared/animationVideoTypes";
import { characterImageStyles } from "../../supabase/functions/_shared/characterImageStyles";
import { videoStyleReference, storyStyleReference } from "../../supabase/functions/_shared/videoStyleReference";
import { characterStyleSample } from "../../supabase/functions/_shared/characterImageStyleSamples";
import { addImageReferences, imageStyleInstructions } from "../../supabase/functions/_shared/imageStyleReference";

afterEach(() => vi.unstubAllGlobals());
function bytes(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as ArrayBuffer); reader.onerror = reject; reader.readAsArrayBuffer(blob); });
}
it.each(whiteboardStyles.map(p => [p.id]))("uses the exact Whiteboard card bytes for %s", async id => {
  const reference = videoStyleReference("whiteboard", id)!;
  expect(Buffer.from(await bytes(reference.image))).toEqual(readFileSync(`src/assets/whiteboard-styles/${id}.webp`));
  expect(reference.direction).toContain(whiteboardStyles.find(p => p.id === id)!.name);
});
it.each(["illustrated", "comic", "silhouette", "papercut", "motiongraphics", "kinetic", "maps", "scientific", "parallax", "data", "stick-figure", "character", "explainer", "director"])("uses the exact video type card for %s", async format => {
  const reference = videoStyleReference(format)!;
  expect(Buffer.from(await bytes(reference.image))).toEqual(readFileSync(`src/assets/create/video-types/${format}.webp`));
});
it.each(characterImageStyles)("keeps the approved Story Frames sample for $name", async preset => {
  const reference = storyStyleReference(preset.name + ". " + preset.direction)!;
  expect(Buffer.from(await bytes(reference.image)).toString("base64")).toBe(characterStyleSample(preset.id));
});
it.each(Object.keys(animationVideoTypes) as AnimationVideoType[])("uses the matching artwork for every %s style", async type => {
  expect(Buffer.from(await bytes(videoStyleReference(type)!.image)))
    .toEqual(Buffer.from(characterStyleSample(animationVideoTypes[type].styles[0]), "base64"));
  for (const id of animationVideoTypes[type].styles) {
    const reference = storyStyleReference(storyPictureStyle(id, type))!;
    expect(Buffer.from(await bytes(reference.image)).toString("base64")).toBe(characterStyleSample(id));
  }
});
it("keeps unknown legacy styles safe and defaults missing Whiteboard IDs to classic", async () => {
  expect(storyStyleReference("custom owner's ink style")).toBeUndefined();
  const fallback = videoStyleReference("whiteboard", "retired-unknown")!;
  expect(Buffer.from(await bytes(fallback.image))).toEqual(readFileSync("src/assets/whiteboard-styles/classic-clipart.webp"));
});
it("sends content and style as different images without copying the style subject", async () => {
  const reference = videoStyleReference("whiteboard", "hyper-realistic")!;
  const form = new FormData();
  addImageReferences(form, new Blob(["saved scene"], {type:"image/png"}), "content.png", reference);
  expect(form.getAll("image[]")).toHaveLength(2);
  expect((form.getAll("image[]")[1] as File).size).toBe(reference.image.size);
  expect(imageStyleInstructions(reference,true)).toContain("shade");
  expect(imageStyleInstructions(reference,true)).toContain("Do not copy the style sample's subject");
});
it("forwards style references through the actual image handler for scenes and edits", async () => {
  const gen = vi.fn(async (..._args: any[]) => ({ok:true,url:"https://example.com/art.png"}));
  let handler: (req: Request) => Promise<Response>;
  vi.stubGlobal("Deno", {serve:(fn: typeof handler)=>{handler=fn;}, env:{get:()=>"https://example.com"}});
  vi.stubGlobal("fetch", vi.fn(async()=>new Response("saved scene",{status:200})));
  const source = readFileSync("supabase/functions/generate-visual/index.ts","utf8").replace(/^import .*;\n/gm, "");
  const code = ts.transpile(source, {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None});
  new Function("corsHeaders", "generateAndStore", "videoStyleReference", code)({},gen,videoStyleReference);
  for (const format of ["whiteboard", "illustrated", "comic", "director"]) {
    const result = await handler!(new Request("https://example.com", {method:"POST", body:JSON.stringify({prompt:"A new scene", format, whiteboard_style:"hyper-realistic", use_prompt_as_is:true})}));
    expect(result.status).toBe(200);
    const reference = gen.mock.lastCall![7] as ReturnType<typeof videoStyleReference>;
    expect(reference!.image.size).toBeGreaterThan(0);
    expect(reference!.direction).toContain(format === "whiteboard" ? "Hyper-realistic" : format === "director" ? "Cinematic" : format === "comic" ? "graphic novel" : "storybook");
  }
  const result = await handler!(new Request("https://example.com",{method:"POST",body:JSON.stringify({prompt:"Edit scene",format:"whiteboard",whiteboard_style:"bw-photo",reference_image_url:"https://example.com/storage/v1/object/public/visuals/generated/123-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png"})}));
  expect(result.status).toBe(200);
  expect(gen.mock.lastCall![5]).toBeInstanceOf(Blob);
  expect(gen.mock.lastCall![7].direction).toContain("Black & white");
});
it("background worker includes the saved Whiteboard selection on every image call", async () => {
  const source = readFileSync("explainer-worker/worker.mjs", "utf8");
  const invokeCode = source.match(/const invoke=([^;]+);/)![1];
  const bridge = vi.fn(async body => body);
  const invoke = new Function("bridge", "job", "token", "return " + invokeCode)(bridge,{id:"job",format:"whiteboard",whiteboard_style:"charcoal-sketch"},"lease");
  await invoke("generate-visual",{prompt:"Scene 1"});
  await invoke("generate-visual",{prompt:"Replacement"});
  for (const [body] of bridge.mock.calls) expect(body.body).toMatchObject({format:"whiteboard",whiteboard_style:"charcoal-sketch"});
});
it("Character Animation keeps the fixed sample when later scene content changes", async () => {
  const source = readFileSync("supabase/functions/_shared/filmPreparationRuntime.ts", "utf8");
  const draw = source.match(/async draw\(source, target, prompt, region, spatial\) \{([\s\S]*?)\n    \},/)![1];
  const reference = storyStyleReference("Charcoal drawing")!;
  const drawFrame = vi.fn(async (...args: any[]) => args);
  const run = new Function("reserve", "drawFrame", "owner", "imageStyle", "return async function(source,target,prompt,region,spatial){"+draw+"}")(vi.fn(),drawFrame,"owner",reference);
  await run("owner/boards/scene-2.png","owner/boards/scene-3.png","New pose",undefined,false);
  expect(drawFrame.mock.lastCall![6]).toBe(reference);
  const illustrate = source.match(/async illustrate\(source, target, prompt, quality\) \{([\s\S]*?)\n    \},/)![1];
  const bucket = {info:vi.fn(async()=>({data:null})),download:vi.fn(async()=>({data:new Blob(["later scene"])}))};
  const gen = vi.fn(async (..._args: any[])=>({ok:true}));
  const body = ts.transpile(illustrate,{target:ts.ScriptTarget.ES2022});
  const illustrateRun = new Function("ownsImage","admin","reserve","generateAndStore","owner","imageStyle","return async function(source,target,prompt,quality){"+body+"}")(()=>true,{storage:{from:()=>bucket}},vi.fn(),gen,"owner",reference);
  await illustrateRun("owner/boards/scene-2.png","owner/boards/scene-3.png","Another shot","medium");
  expect(gen.mock.lastCall![7]).toBe(reference);
});
it("Director's selected Anime style is not replaced by the generic cinematic sample", async () => {
  const reference = videoStyleReference("director",undefined,"Anime")!;
  expect(reference.direction).toContain("Anime");
  expect(Buffer.from(await bytes(reference.image)).toString("base64")).toBe(characterStyleSample("anime"));
});

it("authorizes the worker before resolving private retake pictures and keeps its selected Whiteboard style", async () => {
  const { pictureUuid } = await import("../../supabase/functions/_shared/explainerPictures.mjs");
  const { loadPictureRetake } = await import("../../supabase/functions/_shared/explainerPictureStorage");
  const { Blob: NodeBlob } = await import("node:buffer");
  const owner = "11111111-1111-4111-8111-111111111111";
  const export_id = "22222222-2222-4222-8222-222222222222";
  const request_id = "33333333-3333-4333-8333-333333333333";
  const reference_path = `${owner}/${export_id}/ref-${request_id}.jpg`;
  const picturePath = "generated/123-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png";
  const download = vi.fn(async (path: string) => ({ data: new NodeBlob([
    new Uint8Array(path === reference_path ? [255,216,255,0] : [137,80,78,71,13,10,26,10]),
  ]) }));
  const job = {
    id: export_id, owner_id: owner,
    scenes: [{}, { image: `https://project.test/storage/v1/object/public/visuals/${picturePath}` }],
    edit_request: { kind: "retake", request_id, reference_path, picture_indices: [2] },
  };
  const createClient = vi.fn(() => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: job }) }) }) }),
    storage: { from: () => ({ download }) },
  }));
  const gen = vi.fn(async (..._args: any[]) => ({ ok:true, url:"https://example.test/art.png" }));
  let handler: (req: Request) => Promise<Response>;
  vi.stubGlobal("Deno", {
    serve: (fn: typeof handler) => { handler = fn; },
    env: { get: (key: string) => key === "SUPABASE_URL" ? "https://project.test" : "service-test-key" },
  });
  const source = readFileSync("supabase/functions/generate-visual/index.ts","utf8").replace(/^import .*;\n/gm, "");
  const code = ts.transpile(source, { target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.None });
  const dependencies = { corsHeaders: {}, generateAndStore: gen, videoStyleReference, createClient, pictureUuid, loadPictureRetake };
  new Function(...Object.keys(dependencies), code)(...Object.values(dependencies));
  const request = (key:string) => new Request("https://project.test", { method:"POST", headers:{ Authorization:"Bearer "+key },
    body: JSON.stringify({ prompt:"Reuse @picture2 with the uploaded prop", format:"whiteboard", whiteboard_style:"bw-photo",
      use_prompt_as_is:true, picture_retake:{ export_id, request_id } }) });
  expect((await handler!(request("ordinary-user-key"))).status).toBe(403);
  expect(createClient).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
  expect((await handler!(request("service-test-key"))).status).toBe(200);
  expect(download.mock.calls.map(([path]) => path)).toEqual([reference_path, picturePath]);
  expect(gen.mock.lastCall![7].direction).toContain("Black & white");
  expect(gen.mock.lastCall![8].subjects.map(({ label, image })=>[label, image.type])).toEqual([
    ["the uploaded subject reference", "image/jpeg"], ["@picture2 (scene 2)", "image/png"],
  ]);
});

it("sends the saved retake request ID with artwork calls without exposing uploaded paths", async () => {
  const { pictureRetakeRequest, normalizePictureMentions } = await import("../../supabase/functions/_shared/explainerPictures.mjs");
  expect(normalizePictureMentions("Use @PICTURE05")).toBe("Use @picture5");
  const job = { id:"export", scenes: [{}, {}, {}, {}, { image:"saved-art" }] };
  expect(pictureRetakeRequest(job, { request_id:"replacement", reference_path:"owner/export/ref-x.png", picture_indices:[5] }))
    .toEqual({ picture_retake: { export_id:"export", request_id:"replacement" } });
  expect(() => pictureRetakeRequest(job, { request_id:"replacement", picture_indices:[4] })).toThrow("Scene 4 has no saved image");
  const worker = readFileSync("explainer-worker/worker.mjs", "utf8");
  expect(worker).toContain("pictureRetakeRequest(job, edit)");
  expect(worker.match(/\.\.\.artworkReferences,/g)).toHaveLength(2);
});
