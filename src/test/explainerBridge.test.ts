import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";

const source = readFileSync("supabase/functions/explainer-bridge/index.ts", "utf8").replace(/^import .*;\n/gm, "");
const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
const owner = "11111111-1111-4111-8111-111111111111";
const exportId = "22222222-2222-4222-8222-222222222222";
const token = "33333333-3333-4333-8333-333333333333";
const requestId = "44444444-4444-4444-8444-444444444444";
const jobId = "55555555-5555-4555-8555-555555555555";
const serverKey = "mock-server-only-key";
const workerKey = "mock-worker-token-at-least-32-characters";

function setup(result = { data: { job: { id: jobId } }, error: null } as { data: any; error: any }, lease = token) {
  const invoke = vi.fn().mockResolvedValue(result);
  const job = { id: exportId, owner_id: owner, lease, lease_until: new Date(Date.now() + 60000).toISOString(), presenter_mode: "animated_presenter", presenter_reference: `${owner}/host.png`, scenes: [{ line: "Hello", presenter_request: requestId }] };
  const query: any = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: job }) };
  let handler: ((req: Request) => Promise<Response>) | undefined;
  new Function("createClient", "z", "Deno", code)(
    () => ({ functions: { invoke }, from: () => query }), z,
    { env: { get: (name: string) => ({ SUPABASE_URL: "https://example.test", SUPABASE_SERVICE_ROLE_KEY: serverKey, EXPLAINER_WORKER_TOKEN: workerKey })[name] }, serve: (fn: typeof handler) => { handler = fn; } },
  );
  return { invoke, call: async (extra: Record<string, unknown> = {}, auth = workerKey) => {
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
    expect(bridge.invoke).toHaveBeenCalledWith("character-animation", { headers: { Authorization: `Bearer ${serverKey}` }, body: { action: "submit", model: "ltx", request_id: requestId, duration: 10, image_path: `${owner}/host.png`, prompt: "The same presenter in a steady medium shot, making subtle conversational gestures. Hello", owner_id: owner } });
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