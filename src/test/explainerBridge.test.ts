import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";

const source = readFileSync("supabase/functions/explainer-bridge/index.ts", "utf8").replace(/^import .*;\n/gm, "");
const hookSchemas=readFileSync("supabase/functions/explainer-bridge/hookVision.ts","utf8")
  .replace(/^import .*;\n/gm,"").replace(/^export /gm,"");
const code = ts.transpile(hookSchemas+"\n"+source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
const owner = "11111111-1111-4111-8111-111111111111";
const exportId = "22222222-2222-4222-8222-222222222222";
const token = "33333333-3333-4333-8333-333333333333";
const requestId = "44444444-4444-4444-8444-444444444444";
const jobId = "55555555-5555-4555-8555-555555555555";
const serverKey = "mock-server-only-key";
const workerKey = "mock-worker-token-at-least-32-characters";

function setup(result = { data: { job: { id: jobId } }, error: null } as { data: any; error: any }, lease = token, jobPatch = {}) {
  const signed = vi.fn().mockResolvedValue({data:{signedUrl:"https://example.test/locked.mp4"}});
  const invoke = vi.fn().mockResolvedValue(result);
  const job = { id: exportId, owner_id: owner, lease, lease_until: new Date(Date.now() + 60000).toISOString(), presenter_mode: "animated_presenter", presenter_reference: `${owner}/host.png`, scenes: [{ line: "Hello", presenter_request: requestId }], ...jobPatch };
  const query: any = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: job }) };
  let handler: ((req: Request) => Promise<Response>) | undefined;
  new Function("createClient", "z", "Deno", "MAX_PLANNED_CLIPS", code)(
    () => ({ functions: { invoke }, from: () => query, storage: {from: () => ({ createSignedUrl:signed })} }), z,
    { env: { get: (name: string) => ({ SUPABASE_URL: "https://example.test", SUPABASE_SERVICE_ROLE_KEY: serverKey, EXPLAINER_WORKER_TOKEN: workerKey })[name] }, serve: (fn: typeof handler) => { handler = fn; } },
    2000,
  );
  return { invoke, signed, call: async (extra: Record<string, unknown> = {}, auth = workerKey) => {
    if (!handler) throw new Error("Bridge handler not installed");
    return handler(new Request("https://example.test", { method: "POST", headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" }, body: JSON.stringify({ action: "presenter", id: exportId, token, index: 0, request_id: requestId, ...extra }) }));
  } };
}

describe("presenter bridge authorization", () => {
  it("submits with explicit server authorization and the persisted owner/request ID", async () => {
    const bridge = setup();
    const response = await bridge.call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ job: { id: jobId } });
    expect(bridge.invoke).toHaveBeenCalledWith("character-animation", { headers: { Authorization: `Bearer ${serverKey}` }, body: { action: "submit", request_id: requestId, duration: 10, image_path: `${owner}/host.png`, prompt: "The same presenter in a steady medium shot, making subtle conversational gestures. Hello", owner_id: owner } });
  });
  it("polls an existing job without submitting another generation", async () => {
    const bridge = setup();
    await bridge.call({ job_id: jobId });
    expect(bridge.invoke).toHaveBeenCalledExactlyOnceWith("character-animation", { headers: { Authorization: `Bearer ${serverKey}` }, body: { action: "status", id: jobId, owner_id: owner } });
  });
  it("rejects an invalid worker token before invoking animation", async () => {
    const bridge = setup();
    expect((await bridge.call({}, "invalid")).status).toBe(401);
    expect(bridge.invoke).not.toHaveBeenCalled();
  });
  it("rejects a lost lease before invoking animation", async () => {
    const bridge = setup(undefined, jobId);
    expect((await bridge.call()).status).toBe(409);
    expect(bridge.invoke).not.toHaveBeenCalled();
  });
  it("reports the actual downstream error without exposing server credentials", async () => {
    const bridge = setup({ data: null, error: { message: "Non-2xx", context: new Response(JSON.stringify({ error: `Denied ${serverKey} ${workerKey}` }), { status: 401 }) } });
    const response = await bridge.call();
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Denied [redacted] [redacted]" });
  });
  it("authorizes sibling generation calls explicitly too", async () => {
    const bridge = setup();
    await bridge.call({ action: "invoke", name: "generate-speech", body: { text: "Hello" } });
    expect(bridge.invoke).toHaveBeenCalledWith("generate-speech", { headers: { Authorization: `Bearer ${serverKey}` }, body: { text: "Hello" } });
  });
});
describe("saving progress through the bridge", () => {
  const stored = [{ line: "one", image: "one.png", audio: "one.mp3", saved: true, clip_path: "clip-0" }, { line: "two", image: "two.png" }];
  function saver(lease_until = new Date(Date.now() + 60000).toISOString()) {
    const updates: any[] = [];
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    const job = { id: exportId, owner_id: owner, lease: token, lease_until, scenes: stored };
    const read: any = { select: () => read, eq: () => read, maybeSingle: async () => ({ data: job }) };
    const write: any = { eq: () => write, select: () => write, maybeSingle: async () => ({ data: { id: exportId }, error: null }) };
    let handler: ((req: Request) => Promise<Response>) | undefined;
    new Function("createClient", "z", "Deno", "MAX_PLANNED_CLIPS", code)(
      () => ({ rpc, from: () => ({ ...read, update: (patch: unknown) => { updates.push(patch); return write; } }) }), z,
      { env: { get: (name: string) => ({ SUPABASE_URL: "https://example.test", SUPABASE_SERVICE_ROLE_KEY: serverKey, EXPLAINER_WORKER_TOKEN: workerKey })[name] }, serve: (fn: typeof handler) => { handler = fn; } },
      2000,
    );
    const call = (body: Record<string, unknown>) => handler!(new Request("https://example.test", { method: "POST", headers: { Authorization: `Bearer ${workerKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ id: exportId, token, ...body }) }));
    return { call, rpc, updates };
  }
  it("saves one finished item into its own scene without sending the scene list", async () => {
    const bridge = saver();
    const response = await bridge.call({ action: "save_scene", index: 1, patch: { audio: "two.mp3" }, operation: null });
    expect(response.status).toBe(200);
    expect(bridge.rpc).toHaveBeenCalledExactlyOnceWith("save_explainer_scene", { p_id: exportId, p_token: token, p_index: 1, p_patch: { audio: "two.mp3" }, p_progress: null, p_operation: null, p_set_operation: true });
    expect(bridge.updates).toEqual([]);
  });
  it("never lets an older copy of the scene list erase saved pictures, narration or clips", async () => {
    const bridge = saver();
    await bridge.call({ action: "save", patch: { scenes: [{ line: "one" }] } });
    expect(bridge.updates[0].scenes).toEqual([stored[0], stored[1]]);
    await bridge.call({ action: "save", patch: { scenes: [{ line: "one", timelineSeconds: 9 }, { line: "two", audio: "two.mp3" }, { line: "three" }] } });
    expect(bridge.updates[1].scenes).toEqual([{ ...stored[0], timelineSeconds: 9 }, { ...stored[1], audio: "two.mp3" }, { line: "three" }]);
  });
  it("still accepts a finished item when a long step outlasted the lease and nobody took the job over", async () => {
    const bridge = saver(new Date(Date.now() - 60000).toISOString());
    expect((await bridge.call({ action: "save_scene", index: 0, patch: { image: "late.png" } })).status).toBe(200);
  });
  it("reports a lost lease when another worker holds the job", async () => {
    const bridge = saver();
    bridge.rpc.mockResolvedValue({ data: false, error: null });
    expect((await bridge.call({ action: "save_scene", index: 0, patch: { image: "late.png" } })).status).toBe(409);
  });
});

it("signs only the attached whiteboard motion file owned by the leased export owner", async () => {
  const path = `${owner}/whiteboard-motion/${requestId}.mp4`;
  const bridge = setup(undefined,token,{format:"whiteboard",whiteboard_options:{motionClip:{path}}});
  expect((await bridge.call({action:"download_url",path})).status).toBe(200);
  expect(bridge.signed).toHaveBeenCalledExactlyOnceWith(path,600);
  expect((await bridge.call({action:"download_url",path:`${owner}/whiteboard-motion/${jobId}.mp4`})).status).toBe(403);
  expect((await bridge.call({action:"upload_url",path})).status).toBe(400);
  const foreign = `${jobId}/whiteboard-motion/${requestId}.mp4`;
  const forged = setup(undefined,token,{format:"whiteboard",whiteboard_options:{motionClip:{path:foreign}}});
  expect((await forged.call({action:"download_url", path:foreign})).status).toBe(403);
  expect(forged.signed).not.toHaveBeenCalled();
});
