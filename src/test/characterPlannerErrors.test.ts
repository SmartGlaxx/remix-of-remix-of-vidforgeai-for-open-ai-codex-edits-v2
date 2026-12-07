import { readFileSync } from "node:fs";
import ts from "typescript";
import { expect, it, vi } from "vitest";

const source = readFileSync("supabase/functions/_shared/filmPreparationRuntime.ts", "utf8")
  .replace(/^import .*;\n/gm, "").replace(/export /g, "");
const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
function plannerFor(response: Response) {
  const fetch = vi.fn().mockResolvedValue(response);
  const planner = new Function("backend", "serviceKey", "fetch", code + "\nreturn planner;")(
    "https://backend.test", "test-only", fetch,
  ) as (body: object) => Promise<unknown>;
  return { planner, fetch };
}

it("preserves platform HTTP status and message without resubmitting the paid planner", async () => {
  const { planner, fetch } = plannerFor(Response.json({ code: "WORKER_LIMIT", message: "Resources exhausted" }, { status: 546 }));
  await expect(planner({ automatic: true })).rejects.toThrow("Chapter planner failed (HTTP 546): Resources exhausted");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("retains explicit storyboard validation details", async () => {
  const { planner } = plannerFor(Response.json({ error: "scenes.0.props.14.position Required" }, { status: 502 }));
  await expect(planner({ automatic: true })).rejects.toThrow("Chapter planner failed (HTTP 502): scenes.0.props.14.position Required");
});

it("reports non-JSON service failures by status rather than losing their cause", async () => {
  const { planner, fetch } = plannerFor(new Response("upstream unavailable", { status: 503 }));
  await expect(planner({ automatic: true })).rejects.toThrow("Chapter planner failed (HTTP 503): No error detail was returned.");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("passes a valid saved plan through unchanged", async () => {
  const { planner } = plannerFor(Response.json({ scenes: [], shots: [] }));
  await expect(planner({ automatic: true })).resolves.toEqual({ scenes: [], shots: [] });
});