import { singleFramePrompt, verifyVideoFrame, rerollRejectedFrame, layoutCorrectionPrompt } from "./videoFrameComposition.ts";
import { admin } from "./filmRuntime.ts";
import { IMAGE_MODEL, IMAGE_QUALITY } from "./openai-image.ts";
import { ownsImage } from "./prunaContract.ts";
import { PNG } from "npm:pngjs@7.0.0";
import { Buffer } from "node:buffer";
import type { FrameEditReceipt } from "./automaticDirection.ts";
import { validRegion, type EditRegion } from "./frameMask.ts";
import { requirePng } from "./pngSignature.ts";
import { addImageReferences, imageStyleInstructions, type ImageStyleReference } from "./imageStyleReference.ts";

// pngjs exposes sync at runtime, but its Deno-inferred class type omits it.
const pngDecoder = PNG as unknown as { sync: { read(bytes: Uint8Array): { width: number; height: number; data: Uint8Array } } };

export async function storyboardDigest(path: string, encoded = false) {
  const { data, error } = await admin.storage.from("character-inputs").download(path);
  if (error || !data) throw new Error("A prepared storyboard image is missing.");
  const bytes = new Uint8Array(await data.arrayBuffer());
  requirePng(bytes);
  // Shared spatial boundaries use the same immutable PNG object on both sides.
  if (encoded) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return "png:" + Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
  }
  const raster = pngDecoder.sync.read(Buffer.from(bytes));
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(raster.data));
  return `${raster.width}x${raster.height}:` + Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}

export async function drawFrame(owner:string, source:string, target:string, prompt:string, region?: EditRegion | null, spatial = false, style?: ImageStyleReference, beforeLayoutRetry?: () => Promise<unknown>) {
  if (!ownsImage(owner,source) || !ownsImage(owner,target)) throw new Error("Invalid storyboard image");
  const bucket=admin.storage.from("character-inputs");
  if ((await bucket.info(target)).data) return;
  const key=Deno.env.get("OPENAI_API_KEY");
  if(!key) throw new Error("Image generation is not configured");
  const reference=await bucket.download(source);
  if(reference.error || !reference.data) throw new Error("Reference frame is unavailable");
  const form=new FormData();
  addImageReferences(form, reference.data, source.split("/").pop(), style);
  // The provider uses a full-size canvas even for a tiny movement. Pass the
  // existing image directly and use the region as guidance instead of rasterizing a mask.
  if (validRegion(region)) {
    const percent = (value: number) => (100 * value).toFixed(1) + "%";
    prompt += `
Focus the change in the box starting ${percent(region.x)} from the left and ${percent(region.y)} from the top, ` +
      `spanning ${percent(region.width)} of the image width and ${percent(region.height)} of its height. Preserve the composition and everything outside that box.`;
  }
  const startedAt = Date.now();
  form.set("model",IMAGE_MODEL); form.set("quality",IMAGE_QUALITY); form.set("size","1536x1024");
  const cast = style
    ? "Preserve each participant's identity, position and clothing from the content reference as directed. Render them in the selected visual style. Show a single widescreen frame at the directed instant. "
    : spatial
    ? "Preserve every distinct cast member's face, proportions, wardrobe, palette and style. Show exactly one instance of each visible participant, all together in the same space. No duplicate bodies, inset poses, panels, text or captions. "
    : "Preserve the reference character's exact face, clothing, palette, proportions and art style. Create exactly ONE continuous widescreen animation keyframe showing ONE moment and exactly ONE instance of the reference character. Never show before-and-after poses together, duplicate people, split screens, panels, montages, words or letters. The action describes timing context, not multiple poses to include in this image. ";
  const brief = style ? imageStyleInstructions(style, true) + "\n\n" + cast + prompt : cast + prompt;
  form.set("prompt", singleFramePrompt(brief));
  let attempt = 1;
  let response: Response;
  let bytes: Buffer;
  for (;;) {
    response = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: "Bearer " + key }, body: form });
    const result = await response.json();
    const b64 = result.data?.[0]?.b64_json;
    if (!response.ok || !b64) throw new Error(result.error?.message || "Could not generate storyboard frame");
    bytes = Buffer.from(b64, "base64");
    requirePng(bytes);
    const layoutError = await verifyVideoFrame(key, "data:image/png;base64," + b64);
    if (!layoutError) break;
    if (!rerollRejectedFrame(layoutError, attempt)) throw new Error(layoutError);
    await beforeLayoutRetry?.();
    form.set("prompt", layoutCorrectionPrompt(singleFramePrompt(brief)));
    attempt++;
  }
  // Only the accepted edit supplies the provenance and bytes for this target.
  const digest = await crypto.subtle.digest("SHA-256", await reference.data.arrayBuffer());
  const source_sha256 = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
  const receipt: FrameEditReceipt = { source, target, source_sha256, model: IMAGE_MODEL, quality: IMAGE_QUALITY, prompt: String(form.get("prompt")), edit_region: null, provider_request_id: response.headers.get("x-request-id"), status: response.status };
  const upload = await bucket.upload(target, bytes, { contentType: "image/png" });
  if (upload.error && !(await bucket.info(target)).data) throw upload.error;
  console.info("Storyboard image saved", {
    mode: "whole-frame", regionGuidance: validRegion(region), status: response.status,
    providerRequestId: receipt.provider_request_id, bytes: bytes.length, elapsedMs: Date.now() - startedAt,
  });
  return receipt;
}
