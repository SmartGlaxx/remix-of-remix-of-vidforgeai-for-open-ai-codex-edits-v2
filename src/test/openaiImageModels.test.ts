import { readFileSync } from "node:fs";
import { describe, expect, it, vi, afterEach } from "vitest";
import ts from "typescript";
import { singleFramePrompt, verifyVideoFrame } from "../../supabase/functions/_shared/videoFrameComposition";
import { addImageReferences, imageStyleInstructions } from "../../supabase/functions/_shared/imageStyleReference";
import { characterStyleReference } from "../../supabase/functions/_shared/characterStyleReference";

const source = readFileSync("supabase/functions/_shared/openai-image.ts", "utf8")
  .replace(/^import .*;\n/gm, "").replace(/^export /gm, "");
const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
function loadImageGenerator(createClient = vi.fn(() => { throw new Error("No storage expected for rejected requests"); })) {
  return new Function("createClient", "singleFramePrompt", "verifyVideoFrame", "addImageReferences", "imageStyleInstructions", code + "\nreturn { generateAndStore, IMAGE_MODELS, IMAGE_QUALITY };")(
    createClient, singleFramePrompt, verifyVideoFrame, addImageReferences, imageStyleInstructions,
  );
}

const { generateAndStore, IMAGE_MODELS, IMAGE_QUALITY } = loadImageGenerator();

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
      { model: "gpt-image-2.5-flare", prompt: singleFramePrompt("test"), size: "1536x1024", quality: "low", n: 1, output_format: "png" },
      { model: "gpt-image-2", prompt: singleFramePrompt("test"), size: "1536x1024", quality: "low", n: 1, output_format: "png" },
    ]);
  });

  it("retains medium as the non-explainer default", () => {
    expect(IMAGE_QUALITY).toBe("medium");
  });
});

describe("video artwork composition", () => {
  const encoded = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM3sAAAAASUVORK5CYII=";

  it.each([false, true])("attaches the chosen style separately from subject artwork=%s", async withSubject => {
    vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ b64_json: encoded }] }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: "GRID" } }] }));
    vi.stubGlobal("fetch", fetcher);
    const content = withSubject ? new Blob(["shot input"], { type: "image/png" }) : undefined;
    const style = characterStyleReference("watercolor");
    const result = await generateAndStore("A dancing fox in a clearing", "16:9", "character-inputs", "owner",
      "medium", content, "owner/shot.png", style);
    const [url, { body }] = fetcher.mock.calls[0];
    expect(url).toMatch(/\/images\/edits$/);
    expect(body.get("prompt")).toContain("Watercolor storybook");
    expect(body.get("prompt")).toContain("A dancing fox in a clearing");
    expect(body.get("prompt")).toContain("Do not copy the style sample");
    const files = body.getAll(withSubject ? "image[]" : "image");
    expect(files.map((file: File) => file.name)).toEqual(withSubject ? ["film-reference.png", "visual-style.webp"] : ["visual-style.webp"]);
    expect(files.at(-1).type).toBe("image/webp");
    expect(files.at(-1).size).toBe(style!.image.size);
    expect(result).toMatchObject({ ok: false, status: 422 });
  });

  it.each([
    ["2×2 grid", "Generate a 2×2 grid of four moments", "GRID", false],
    ["bordered image", "Generate a framed scene", "BORDER", false],
    ["layered pictures", "Generate stacked inset pictures", "LAYERED", false],
    ["line-divided image", "Separate two views with a line or box", "DIVIDED", false],
    ["single full-frame scene", "Generate one continuous full-frame scene", "SINGLE", true],
  ] as const)("handles a mocked %s before saving", async (_name, prompt, verdict, accepted) => {
    vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ b64_json: encoded }] }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: verdict } }] }));
    vi.stubGlobal("fetch", fetcher);
    const upload = vi.fn().mockResolvedValue({ error: null });
    const storage = { from: () => ({ upload, getPublicUrl: () => ({ data: { publicUrl: "https://saved.test/frame.png" } }) }) };
    const { generateAndStore } = loadImageGenerator(vi.fn(() => ({ storage })));
    const result = await generateAndStore(prompt, "16:9", "visuals", "test", "low");
    if (accepted) {
      expect(result.ok).toBe(true);
      expect(upload).toHaveBeenCalledOnce();
    } else {
      expect(result).toMatchObject({ ok: false, status: 422, error: expect.stringMatching(/grid|split-screen|border|layered|dividing/) });
      expect(upload).not.toHaveBeenCalled();
    }
  });

  it.each([
    ["visuals", false, "GRID", false],
    ["visuals", true, "UNCLEAR", false],
    ["character-inputs", false, "GRID", false],
    ["character-inputs", false, "BORDER", false],
    ["character-inputs", true, "LAYERED", false],
    ["character-inputs", true, "DIVIDED", false],
    ["character-inputs", true, "SINGLE", true],
    ["visuals", false, "SINGLE", true],
  ] as const)("checks %s video artwork before storage (edit=%s, layout=%s)", async (bucket, edit, verdict, accepted) => {
    vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ b64_json: encoded }] }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: verdict } }] }));
    vi.stubGlobal("fetch", fetcher);
    const upload = vi.fn().mockResolvedValue({ error: null });
    const storage = { from: () => ({ upload, getPublicUrl: () => ({ data: { publicUrl: "https://saved.test/frame.png" } }) }) };
    const { generateAndStore } = loadImageGenerator(vi.fn(() => ({ storage })));
    const result = await generateAndStore("Generate a 3×3 collage of nine moments", "16:9", bucket, "test",
      "low", edit ? new Blob(["reference image"]) : undefined);
    const body = fetcher.mock.calls[0][1].body;
    const prompt = edit ? body.get("prompt") : JSON.parse(body).prompt;
    expect(prompt).toContain("exactly one full-bleed frame");
    expect(prompt).toContain("Never divide the image into a grid, matrix");
    const review = JSON.parse(fetcher.mock.calls[1][1].body);
    expect(review.messages[1].content[0].image_url.url).toBe("data:image/png;base64," + encoded);
    expect(fetcher).toHaveBeenCalledTimes(2);
    if (accepted) {
      expect(upload).toHaveBeenCalledOnce();
      expect(result.ok).toBe(true);
    } else {
      expect(upload).not.toHaveBeenCalled();
      expect(result).toMatchObject({ ok: false, status: 422 });
    }
  });
});
