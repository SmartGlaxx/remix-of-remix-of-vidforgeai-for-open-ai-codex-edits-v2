import { readFileSync } from "node:fs";
import { describe, expect, it, vi, afterEach } from "vitest";
import ts from "typescript";

const source = readFileSync("supabase/functions/_shared/openai-image.ts", "utf8")
  .replace(/^import .*;\n/gm, "").replace(/^export /gm, "");
const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
const { generateAndStore, IMAGE_MODELS, IMAGE_QUALITY } = new Function("createClient", code + "\nreturn { generateAndStore, IMAGE_MODELS, IMAGE_QUALITY };")(() => { throw new Error("No storage expected for rejected requests"); });

afterEach(() => vi.unstubAllGlobals());

describe("OpenAI image model repair", () => {
  it("uses flare then GPT Image 2, without retired models", () => {
    expect(IMAGE_MODELS).toEqual(["gpt-image-2.5-flare", "gpt-image-2"]);
  });

  it("preserves low quality on a definitively rejected model fallback", async () => {
    vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "The model does not exist" } }), { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "Invalid prompt" } }), { status: 400 }));
    vi.stubGlobal("fetch", fetcher);
    await generateAndStore("test", "16:9", "visuals", "test", "low");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.map(call => JSON.parse(call[1].body))).toEqual([
      { model: "gpt-image-2.5-flare", prompt: "test", size: "1536x1024", quality: "low", n: 1 },
      { model: "gpt-image-2", prompt: "test", size: "1536x1024", quality: "low", n: 1 },
    ]);
  });

  it("retains medium as the non-explainer default", () => {
    expect(IMAGE_QUALITY).toBe("medium");
  });
});