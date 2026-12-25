import { readFileSync } from "node:fs";
import { describe, expect, it, vi, afterEach } from "vitest";
import ts from "typescript";
import { singleFramePrompt, verifyVideoFrame, rerollRejectedFrame, maxLayoutAttempts, layoutCorrectionPrompt, layoutDefects, whiteboardReview } from "../../supabase/functions/_shared/videoFrameComposition";
import { addImageReferences, imageStyleInstructions } from "../../supabase/functions/_shared/imageStyleReference";
import { characterStyleReference } from "../../supabase/functions/_shared/characterStyleReference";

const source = readFileSync("supabase/functions/_shared/openai-image.ts", "utf8")
  .replace(/^import .*;\n/gm, "").replace(/^export /gm, "");
const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
function loadImageGenerator(createClient = vi.fn(() => { throw new Error("No storage expected for rejected requests"); })) {
  return new Function("createClient", "singleFramePrompt", "verifyVideoFrame", "rerollRejectedFrame", "maxLayoutAttempts", "addImageReferences", "imageStyleInstructions", "layoutCorrectionPrompt", code + "\nreturn { generateAndStore, IMAGE_MODELS, IMAGE_QUALITY };")(
    createClient, singleFramePrompt, verifyVideoFrame, rerollRejectedFrame, maxLayoutAttempts, addImageReferences, imageStyleInstructions, layoutCorrectionPrompt,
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
    const fetcher = vi.fn(async (url: string, _request: RequestInit) => url.endsWith("/chat/completions")
      ? Response.json({ choices: [{ message: { content: "GRID" } }] })
      : Response.json({ data: [{ b64_json: encoded }] }));
    vi.stubGlobal("fetch", fetcher);
    const content = withSubject ? new Blob(["shot input"], { type: "image/png" }) : undefined;
    const style = characterStyleReference("watercolor");
    const result = await generateAndStore("A dancing fox in a clearing", "16:9", "character-inputs", "owner",
      "medium", content, "owner/shot.png", style);
    const [url, { body }] = fetcher.mock.calls[0];
    if (!(body instanceof FormData)) throw new Error("Expected an image edit request");
    expect(url).toMatch(/\/images\/edits$/);
    expect(body.get("prompt")).toContain("Watercolor storybook");
    expect(body.get("prompt")).toContain("A dancing fox in a clearing");
    expect(body.get("prompt")).toContain("Do not copy the style sample");
    const files = body.getAll(withSubject ? "image[]" : "image");
    expect(files.map(file => typeof file === "string" ? file : file.name)).toEqual(withSubject ? ["film-reference.png", "visual-style.webp"] : ["visual-style.webp"]);
    expect(files.at(-1)).toMatchObject({ type: "image/webp", size: style!.image.size });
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
    const fetcher = vi.fn(async (url: string, _request: RequestInit) => url.endsWith("/chat/completions")
      ? Response.json({ choices: [{ message: { content: verdict } }] })
      : Response.json({ data: [{ b64_json: encoded }] }));
    vi.stubGlobal("fetch", fetcher);
    const upload = vi.fn().mockResolvedValue({ error: null });
    const storage = { from: () => ({ upload, getPublicUrl: () => ({ data: { publicUrl: "https://saved.test/frame.png" } }) }) };
    const { generateAndStore } = loadImageGenerator(vi.fn(() => ({ storage })));
    const result = await generateAndStore(prompt, "16:9", "visuals", "test", "low");
    expect(fetcher).toHaveBeenCalledTimes(accepted ? 2 : 6);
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
    const fetcher = vi.fn(async (url: string, _request: RequestInit) => url.endsWith("/chat/completions")
      ? Response.json({ choices: [{ message: { content: verdict } }] })
      : Response.json({ data: [{ b64_json: encoded }] }));
    vi.stubGlobal("fetch", fetcher);
    const upload = vi.fn().mockResolvedValue({ error: null });
    const storage = { from: () => ({ upload, getPublicUrl: () => ({ data: { publicUrl: "https://saved.test/frame.png" } }) }) };
    const { generateAndStore } = loadImageGenerator(vi.fn(() => ({ storage })));
    const result = await generateAndStore("Generate a 3×3 collage of nine moments", "16:9", bucket, "test",
      "low", edit ? new Blob(["reference image"]) : undefined);
    const body = fetcher.mock.calls[0][1].body;
    const prompt = body instanceof FormData ? body.get("prompt") : JSON.parse(String(body)).prompt;
    expect(prompt).toContain("exactly one full-bleed frame");
    expect(prompt).toContain("Never divide the image into a grid, matrix");
    const review = JSON.parse(String(fetcher.mock.calls[1][1].body));
    expect(review.messages[1].content[0].image_url.url).toBe("data:image/png;base64," + encoded);
    expect(fetcher).toHaveBeenCalledTimes(accepted || verdict === "UNCLEAR" ? 2 : 6);
    if (accepted) {
      expect(upload).toHaveBeenCalledOnce();
      expect(result.ok).toBe(true);
    } else {
      expect(upload).not.toHaveBeenCalled();
      expect(result).toMatchObject({ ok: false, status: 422 });
    }
  });
});

it("re-rolls a rejected frame with corrective layout instructions and saves only the accepted bytes", async () => {
  vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
  const image = (bytes: string) => Response.json({ data: [{ b64_json: btoa(bytes) }] });
  const review = (verdict: string) => Response.json({ choices: [{ message: { content: verdict } }] });
  const fetcher = vi.fn().mockResolvedValueOnce(image("rejected")).mockResolvedValueOnce(review("BORDER"))
    .mockResolvedValueOnce(image("accepted")).mockResolvedValueOnce(review("SINGLE"));
  vi.stubGlobal("fetch", fetcher);
  const upload = vi.fn().mockResolvedValue({ error: null });
  const { generateAndStore } = loadImageGenerator(vi.fn(() => ({ storage: { from: () => ({
    upload, getPublicUrl: () => ({ data: { publicUrl: "https://saved.test/accepted.png" } }),
  }) } })));
  const beforeLayoutRetry = vi.fn().mockResolvedValue(undefined);
  await expect(generateAndStore("One scene", "16:9", "visuals", "test", "low", undefined, undefined, undefined,
    { beforeLayoutRetry })).resolves.toEqual({ ok: true, url: "https://saved.test/accepted.png" });
  expect(fetcher).toHaveBeenCalledTimes(4);
  const initial = JSON.parse(fetcher.mock.calls[0][1].body);
  const retry = JSON.parse(fetcher.mock.calls[2][1].body);
  expect(retry).toMatchObject({model: initial.model, quality: initial.quality, size: initial.size});
  expect(retry.prompt).toBe(layoutCorrectionPrompt(initial.prompt, false, layoutDefects.BORDER.error));
  expect(beforeLayoutRetry).toHaveBeenCalledOnce();
  expect(upload).toHaveBeenCalledOnce();
  expect(Array.from(upload.mock.calls[0][1])).toEqual(Array.from(new TextEncoder().encode("accepted")));
});

it.each(["data", "diagram"])("bypasses layout review and the single-frame prompt wrapper for %s", async format => {
  vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ data: [{ b64_json: btoa("diagram") }] }));
  vi.stubGlobal("fetch", fetcher);
  const upload = vi.fn().mockResolvedValue({ error: null });
  const { generateAndStore } = loadImageGenerator(vi.fn(() => ({ storage: { from: () => ({
    upload, getPublicUrl: () => ({ data: { publicUrl: "https://saved.test/diagram.png" } }),
  }) } })));
  await expect(generateAndStore("Draw a chart grid", "16:9", "visuals", "test", "low", undefined, undefined, undefined,
    { format })).resolves.toMatchObject({ ok: true });
  expect(fetcher).toHaveBeenCalledOnce();
  expect(JSON.parse(fetcher.mock.calls[0][1].body).prompt).toBe("Draw a chart grid");
  expect(upload).toHaveBeenCalledOnce();
});

it("counts a model fallback toward the three-request cap", async () => {
  vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
  const missing = Response.json({ error: { message: "The model does not exist" } }, { status: 404 });
  const image = () => Response.json({ data: [{ b64_json: btoa("image") }] });
  const defect = () => Response.json({ choices: [{ message: { content: "DIVIDED" } }] });
  const fetcher = vi.fn().mockResolvedValueOnce(missing).mockResolvedValueOnce(image()).mockResolvedValueOnce(defect())
    .mockResolvedValueOnce(image()).mockResolvedValueOnce(defect());
  vi.stubGlobal("fetch", fetcher);
  await expect(generateAndStore("One scene", "16:9", "visuals", "test", "low")).resolves.toMatchObject({ ok: false, status: 422 });
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith("/images/generations"))).toHaveLength(3);
  expect(JSON.parse(fetcher.mock.calls[3][1].body).prompt).toBe(layoutCorrectionPrompt(JSON.parse(fetcher.mock.calls[1][1].body).prompt, false, layoutDefects.DIVIDED.error));
});

it("does not replay an uncertain provider failure after a confirmed layout retry", async () => {
  vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [{ b64_json: btoa("rejected") }] }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: "BORDER" } }] }))
    .mockRejectedValueOnce(new Error("Lost provider response"));
  vi.stubGlobal("fetch", fetcher);
  await expect(generateAndStore("One scene", "16:9", "visuals", "test", "low")).rejects.toThrow("Lost provider response");
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it("reserves the extra image allowance before buying a layout retry", async () => {
  vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [{ b64_json: btoa("rejected") }] }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: "BORDER" } }] }));
  vi.stubGlobal("fetch", fetcher);
  await expect(generateAndStore("One scene", "16:9", "visuals", "test", "low", undefined, undefined, undefined,
    { beforeLayoutRetry: async () => { throw new Error("Image allowance reached"); } })).rejects.toThrow("Image allowance reached");
  expect(fetcher).toHaveBeenCalledTimes(2);
});

describe("whiteboard image layout", () => {
  const image = () => Response.json({ data: [{ b64_json: btoa("board") }] });
  const review = (verdict: string) => Response.json({ choices: [{ message: { content: verdict } }] });
  const saved = () => vi.fn(() => ({ storage: { from: () => ({
    upload: vi.fn().mockResolvedValue({ error: null }), getPublicUrl: () => ({ data: { publicUrl: "https://saved.test/board.png" } }),
  }) } }));

  it("sends the borderless whiteboard rule on the first request and uses the whiteboard check", async () => {
    vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
    const fetcher = vi.fn().mockResolvedValueOnce(image()).mockResolvedValueOnce(review("SINGLE"));
    vi.stubGlobal("fetch", fetcher);
    const { generateAndStore } = loadImageGenerator(saved());
    await expect(generateAndStore("A piggy bank at 20% across; a ladder at 70% across", "16:9", "visuals", "test", "low",
      undefined, undefined, undefined, { format: "whiteboard" })).resolves.toMatchObject({ ok: true });
    const first = JSON.parse(fetcher.mock.calls[0][1].body).prompt;
    expect(first).toBe(singleFramePrompt("A piggy bank at 20% across; a ladder at 70% across", true));
    expect(first).toContain("one continuous sheet of plain white paper");
    expect(first).toContain("Never enclose a subject in a box");
    expect(first).not.toContain("single camera capture");
    const check = JSON.parse(fetcher.mock.calls[1][1].body);
    expect(check.messages[0].content).toBe(whiteboardReview);
    expect(check.messages[0].content).toContain("several isolated subjects with blank white paper between them");
    expect(check.messages[1].content[0].image_url.detail).toBe("high");
  });

  it.each(["BORDER", "PANELS", "DIVIDED", "LAYERED", "GRID"] as const)("reports %s by name and corrects that defect on the retry", async verdict => {
    vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
    const fetcher = vi.fn(async (url: string, _request: RequestInit) => url.endsWith("/chat/completions") ? review(verdict) : image());
    vi.stubGlobal("fetch", fetcher);
    const { generateAndStore } = loadImageGenerator();
    const result = await generateAndStore("Two drawings", "16:9", "visuals", "test", "low", undefined, undefined, undefined, { format: "whiteboard" });
    expect(result).toEqual({ ok: false, status: 422, error: layoutDefects[verdict].error });
    expect(JSON.parse(String(fetcher.mock.calls[2][1].body)).prompt).toContain(layoutDefects[verdict].fix);
    expect(new Set(Object.values(layoutDefects).map(defect => defect.error)).size).toBe(5);
  });

  it("does not treat the whiteboard-only PANELS verdict as a confirmed defect for other formats", async () => {
    await expect(verifyVideoFrame("k", "data:image/png;base64,AA", (async () => review("PANELS")) as typeof fetch))
      .resolves.toMatch(/could not confirm/);
  });
});

it("sends an uploaded picture and a numbered scene as content before the locked style sample", async () => {
  vi.stubGlobal("Deno", { env: { get: () => "test-only-key" } });
  const fetcher = vi.fn(async (url: string, _request: RequestInit) => url.endsWith("/chat/completions")
    ? Response.json({ choices: [{ message: { content: "SINGLE" } }] })
    : Response.json({ data: [{ b64_json: btoa("replacement") }] }));
  vi.stubGlobal("fetch", fetcher);
  const api = loadImageGenerator(vi.fn(() => ({
    storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: "https://test.invalid/generated.png" } }) }) },
  })));
  const style = characterStyleReference("watercolor");
  await api.generateAndStore("Reuse the person from @picture5 in the uploaded hat.", "16:9", "visuals", "generated", "low",
    undefined, undefined, style, { format: "whiteboard", subjects: [
      { name: "subject-1.jpg", label: "the uploaded subject reference", image: new Blob(["hat"], { type: "image/jpeg" }) },
      { name: "subject-2.png", label: "@picture5 (scene 5)", image: new Blob(["person"], { type: "image/png" }) },
    ] });
  const [url, { body }] = fetcher.mock.calls[0];
  expect(url).toMatch(/\/images\/edits$/);
  const data = body as FormData;
  expect(data.getAll("image[]").map(file => (file as File).name)).toEqual(["subject-1.jpg", "subject-2.png", "visual-style.webp"]);
  expect(data.get("prompt")).toContain("Image 2 is @picture5 (scene 5)");
  expect(data.get("prompt")).toContain("Image 3 is the visual style sample");
  expect(data.get("prompt")).toContain("Reuse the person from @picture5 in the uploaded hat.");
});
