import { readFileSync } from "node:fs";
import ts from "typescript";
import { expect, it, vi } from "vitest";
import { stitchEnvelope, STITCH_ENDPOINT } from "../../supabase/functions/_shared/stitchContract";
import { narrationCue } from "../../supabase/functions/_shared/narratedCuts";

it("uses exactly the same explicit PyAI voice across chapters and never regenerates saved narration", async () => {
  const source = readFileSync("supabase/functions/_shared/filmPreparationRuntime.ts", "utf8")
    .replace(/^import .*;\n/gm, "").replace(/export /g, "");
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
  const saved = new Set<string>();
  const bucket = { info: async (path: string) => ({ data: saved.has(path) ? {} : null }),
    download: async () => ({ data: { arrayBuffer: async () => new ArrayBuffer(8) } }),
    upload: async (path: string) => { saved.add(path); return {}; } };
  const fetchMock = vi.fn(async () => new Response(new Uint8Array(8), { headers: { "Content-Type": "audio/wav" } }));
  const makeServices = new Function("admin", "backend", "serviceKey", "filmServices", "loadFilm", "recordedSeconds", "locateMovement", "drawFrame", "storyboardDigest", "fetch", code + "\nreturn preparationServices;")(
    { storage: { from: () => bucket } }, "https://backend.test", "test-only", () => ({}), () => ({}), () => 4, vi.fn(), vi.fn(), vi.fn(), fetchMock,
  );
  const services = makeServices("film", "owner");
  await services.narrate("First chapter", "owner/narration-film-0.wav", false);
  await services.narrate("Second chapter", "owner/narration-film-1.wav", false);
  await services.narrate("First chapter", "owner/narration-film-0.wav", true);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const bodies = fetchMock.mock.calls.map(call => JSON.parse((call as unknown as [string, RequestInit])[1].body as string));
  expect(bodies.map(body => body.voice)).toEqual(["stock_ava_en_us", "stock_ava_en_us"]);
  expect(bodies.map(body => body.private_chapter)).toEqual([true, true]);
});

it("removes native LTX voices from the actual narrated stitch request", async () => {
  const source = readFileSync("supabase/functions/_shared/filmRuntime.ts", "utf8")
    .replace(/^import .*;\n/gm, "").replace(/export /g, "");
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
  const query = { select() { return this; }, eq() { return this; },
    single: async () => ({ data: { owner_id: "owner", preparation: { narrated: true } } }),
    order: async () => ({ data: [{ index: 0, line: "One same voice." }] }) };
  const fetchMock = vi.fn(async () => Response.json({ id: "stitch-saved-clips" }));
  const services = new Function("Deno", "createClient", "STITCH_ENDPOINT", "stitchEnvelope", "narrationCue", "fetch", "AbortSignal", code + "\nreturn filmServices;")(
    { env: { get: () => "https://backend.test" } }, () => ({ from: () => query }), STITCH_ENDPOINT, stitchEnvelope, narrationCue, fetchMock, { timeout: () => undefined },
  )("film", "owner");
  const result = await services.stitch({ key: "chapter-0", indices: [0], state: "pending" },
    [{ url: "https://saved.test/clip.mp4", shot_index: 0 }], "https://saved.test/narrator.wav");
  expect(result).toEqual({ job_id: "stitch-saved-clips", state: "queued" });
  const request = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
  expect(request.input.params.preserve_clip_audio).toBe(false);
  expect(request.input.params.narrated_cuts).toBe(true);
  expect(request.input.params.voiceover_url).toBe("https://saved.test/narrator.wav");
});