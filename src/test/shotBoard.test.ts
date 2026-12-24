import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import ts from "typescript";
import { validRegion } from "../../supabase/functions/_shared/frameMask";
import { requirePng } from "../../supabase/functions/_shared/pngSignature";
import { singleFramePrompt, verifyVideoFrame, rerollRejectedFrame, layoutCorrectionPrompt } from "../../supabase/functions/_shared/videoFrameComposition";
import { ownsImage } from "../../supabase/functions/_shared/prunaContract";
import { addImageReferences, imageStyleInstructions } from "../../supabase/functions/_shared/imageStyleReference";

it.each(["SINGLE", "GRID", "BORDER", "LAYERED", "DIVIDED", "BORDER_THEN_SINGLE"])("reviews a static-camera ending (%s) before saving, with no PNG raster work", async verdict => {
  const source = readFileSync("supabase/functions/_shared/shotBoard.ts", "utf8")
    .replace(/^import .*;\n/gm, "").replace(/export /g, "");
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
  const encoded = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM3sAAAAASUVORK5CYII=";
  const bytes = Buffer.from(encoded, "base64");
  const openBytes = Uint8Array.from(bytes);
  const header = new DataView(openBytes.buffer);
  header.setUint32(16, 1536);
  header.setUint32(20, 1024);
  const opening = new Blob([openBytes], { type: "image/png" });
  Object.defineProperty(opening, "arrayBuffer", { value: async () => openBytes.buffer });
  const bucket = {
    info: vi.fn().mockResolvedValue({ data: null }),
    download: vi.fn().mockResolvedValue({ data: opening }),
    upload: vi.fn().mockResolvedValue({}),
  };
  let edits = 0;
  const fetch = vi.fn(async (_url: string, request: RequestInit) => {
    if (_url.endsWith("/chat/completions")) {
      return Response.json({ choices: [{ message: { content: verdict === "BORDER_THEN_SINGLE" ? (edits === 1 ? "BORDER" : "SINGLE") : verdict } }] });
    }
    const body = request.body as FormData;
    expect(body.get("prompt")).toContain("Never divide the image into a grid, matrix");
    expect(body.has("mask")).toBe(false);
    expect(body.get("prompt")).toContain("starting 16.5% from the left");
    expect(body.get("prompt")).toContain("Hold camera fixed.");
    const ref = body.get("image") as File;
    const raw = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(ref);
    });
    expect(new Uint8Array(raw)).toEqual(openBytes);
    return Response.json({ data: [{ b64_json: encoded }] }, { headers: { "x-request-id": "mock-edit-" + ++edits } });
  });
  const read = vi.fn(() => { throw new Error("PNG decoding must not run in drawFrame"); });
  const drawFrame = new Function("admin", "IMAGE_MODEL", "IMAGE_QUALITY", "ownsImage", "Deno", "Buffer", "PNG",
    "validRegion", "requirePng", "fetch", "Blob", "FormData", "crypto", "singleFramePrompt", "verifyVideoFrame", "rerollRejectedFrame", "addImageReferences", "imageStyleInstructions", "layoutCorrectionPrompt", code + "\nreturn drawFrame;")(
    { storage: { from: () => bucket } }, "image-model", "medium", ownsImage, { env: { get: () => "test-key" } },
    Buffer, { sync: { read } }, validRegion, requirePng, fetch, Blob, FormData, { subtle: { digest: async () => new ArrayBuffer(32) } },
    singleFramePrompt, (key: string, image: string) => verifyVideoFrame(key, image, fetch), rerollRejectedFrame, addImageReferences, imageStyleInstructions, layoutCorrectionPrompt,
  );
  const result = drawFrame("owner", "owner/start.png", "owner/end.png", "Hold camera fixed.",
    { x: 0.165, y: 0.63, width: 0.109, height: 0.36 });
  if (verdict === "SINGLE" || verdict === "BORDER_THEN_SINGLE") {
    await expect(result).resolves.toMatchObject({ edit_region: null, provider_request_id: verdict === "SINGLE" ? "mock-edit-1" : "mock-edit-2", status: 200 });
    expect(bucket.upload).toHaveBeenCalledOnce();
    expect(bucket.upload).toHaveBeenCalledWith("owner/end.png", bytes, { contentType: "image/png" });
  } else {
    await expect(result).rejects.toThrow(/grid or split-screen|border|layered|dividing/);
    expect(bucket.upload).not.toHaveBeenCalled();
  }
  expect(read).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(verdict === "SINGLE" ? 2 : verdict === "BORDER_THEN_SINGLE" ? 4 : 6);
});
