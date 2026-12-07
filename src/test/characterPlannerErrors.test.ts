import { readFileSync } from "node:fs";
import ts from "typescript";
import { expect, it, vi } from "vitest";

const source = readFileSync("supabase/functions/_shared/filmPreparationRuntime.ts", "utf8")
  .replace(/^import .*;\n/gm, "").replace(/export /g, "");
const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
function plannerFor(response?: Response) {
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

it("retries once when fetch rejects with a lost planner connection", async () => {
  const result = { scenes: [], shots: [] };
  const { planner, fetch } = plannerFor(Response.json(result));
  fetch.mockRejectedValueOnce(new TypeError("error reading a body from connection"));
  await expect(planner({ automatic: true })).resolves.toEqual(result);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[0]).toEqual(fetch.mock.calls[1]);
});

it("retries if the response stream disconnects after sending its headers", async () => {
  const { planner, fetch } = plannerFor(Response.json({ shots: [] }));
  fetch.mockResolvedValueOnce(new Response(new ReadableStream({
    start(controller) { controller.error(new Error("ECONNRESET")); },
  })));
  await expect(planner({})).resolves.toEqual({ shots: [] });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("retries a reported upstream disconnect, then preserves the error if it recurs", async () => {
  const { planner, fetch } = plannerFor();
  fetch.mockImplementation(async () => Response.json({ error: "error reading a body from connection" }, { status: 500 }));
  await expect(planner({})).rejects.toThrow("HTTP 500): error reading a body from connection");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each([400, 502])("does not retry HTTP %s even when the error quotes a connection message", async status => {
  const { planner, fetch } = plannerFor(Response.json({ error: "Validation failed for text: fetch failed" }, { status }));
  await expect(planner({})).rejects.toThrow(`HTTP ${status}): Validation failed`);
  expect(fetch).toHaveBeenCalledTimes(1);
});
