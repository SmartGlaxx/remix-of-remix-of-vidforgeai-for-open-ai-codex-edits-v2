import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { expect, it, vi } from "vitest";

const code = ts.transpile(readFileSync("supabase/functions/explainer-manage/index.ts", "utf8").replace(/^import .*;\n/gm, ""), { target: ts.ScriptTarget.ES2022 });
const owner = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
function setup(operation: string | null = null, foreign = false) {
  let handler: ((request: Request) => Promise<Response>) | undefined;
  const filters: Record<string, unknown> = {};
  const update = vi.fn().mockReturnThis();
  const remove = vi.fn();
  const query = {
    select: vi.fn().mockReturnThis(), update, delete: remove,
    eq: vi.fn((key: string, value: unknown) => { filters[key] = value; return query; }),
    is: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn(async () => ({ data: foreign ? null : { id, owner_id: owner, state: "attention", operation } })),
  };
  new Function("createClient", "z", "Deno", code)(() => ({
    auth: { getUser: async () => ({ data: { user: { id: owner } } }) },
    from: () => query,
  }), z, { env: { get: () => "mock" }, serve: (fn: typeof handler) => { handler = fn; } });
  return { update, remove, filters, call: async (action = "retry", ack = false) => {
    if (!handler) throw new Error("Handler missing");
    return handler(new Request("https://example.test", { method: "POST", headers: { Authorization: "Bearer mock", "Content-Type": "application/json" }, body: JSON.stringify({ action, export_id: id, ack_uncertain: ack }) }));
  } };
}
it.each(["retry", "delete"])("rejects %s for another owner's export before mutation", async action => {
  const test = setup(null, true);
  expect((await test.call(action)).status).toBe(404);
  expect(test.filters.owner_id).toBe(owner);
  expect(test.update).not.toHaveBeenCalled();
  expect(test.remove).not.toHaveBeenCalled();
});
it("preserves an uncertain paid operation until explicit confirmation", async () => {
  const test = setup("Generating artwork");
  const response = await test.call();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ requires_confirmation: true });
  expect(test.update).not.toHaveBeenCalled();
});
it("requeues the same failed export without changing assets or settings", async () => {
  const test = setup();
  expect((await test.call()).status).toBe(200);
  expect(test.filters.id).toBe(id);
  expect(test.update).toHaveBeenCalledExactlyOnceWith({ state: "queued", progress: "Retry queued", error: null, lease: null, lease_until: null, operation: null });
});