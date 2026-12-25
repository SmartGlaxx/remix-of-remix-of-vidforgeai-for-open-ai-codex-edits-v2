import { Buffer } from "node:buffer";
import { singleFramePrompt, verifyVideoFrame, rerollRejectedFrame, maxLayoutAttempts, layoutCorrectionPrompt } from "./videoFrameComposition.ts";
import { requirePng } from "./pngSignature.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { addImageReferences, imageStyleInstructions, type ImageStyleReference, type SubjectImageReference } from "./imageStyleReference.ts";

// OpenAI account image models; preserve low explainer / medium storyboard quality. Never use "high".
export const IMAGE_MODELS = ["gpt-image-2.5-flare", "gpt-image-2"];
export const IMAGE_MODEL = IMAGE_MODELS[0];
export const IMAGE_QUALITY = "medium";

export function openaiSize(aspectRatio: string) {
  return aspectRatio === "9:16" ? "1024x1536" : aspectRatio === "1:1" ? "1024x1024" : "1536x1024";
}

export type GenResult = { ok: true; url: string } | { ok: false; status: number; error: string };

export async function generateAndStore(prompt: string, aspectRatio: string, bucket: string, prefix: string, quality: "low" | "medium" = IMAGE_QUALITY, reference?: Blob, privatePath?: string, style?: ImageStyleReference, options?: {
  format?: "data" | "diagram" | "whiteboard";
  beforeLayoutRetry?: () => Promise<unknown>;
  subjects?: SubjectImageReference[];
}): Promise<GenResult> {
  const key = Deno.env.get("OPENAI_API_KEY");
  if (!key) return { ok: false, status: 500, error: "Image generation is not configured" };

  const videoArt = bucket === "visuals" || bucket === "character-inputs";
  const subjects = options?.subjects ?? [];
  const content = subjects.length ? [
    ...subjects.map(({ label }, i) => `Image ${i + 1 + Number(!!reference)} is ${label}.`),
    "Use each subject image only for the person, object, pose, or layout requested in the replacement direction. Keep the selected video style and produce one scene. Do not show the reference labels in the artwork.",
  ].join(" ") : "";
  const brief = [style && imageStyleInstructions(style, Number(!!reference) + subjects.length), content, prompt].filter(Boolean).join("\n\n");
  const edit = !!(reference || style || subjects.length);
  const diagram = options?.format === "data" || options?.format === "diagram";
  const whiteboard = options?.format === "whiteboard";
  const reviewLayout = videoArt && !diagram;
  const imagePrompt = videoArt && !diagram ? singleFramePrompt(brief, whiteboard) : brief.slice(0, 32000);
  let res: Response | null = null;
  let body: any = {};
  let model = IMAGE_MODELS[0];
  let bytes: Uint8Array | undefined;
  let generationAttempts = 0;
  let rerolled = false;
  let defect: string | undefined;
  let providerFailures = 0;
  while (providerFailures < 6) {
    const fields = { model, prompt: rerolled ? layoutCorrectionPrompt(imagePrompt, whiteboard, defect) : imagePrompt, size: openaiSize(aspectRatio), quality };
    const headers = new Headers({ Authorization: `Bearer ${key}` });
    let payload: FormData | string;
    if (edit) {
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) form.append(name, value);
      addImageReferences(form, reference, undefined, style, subjects);
      if ((style || subjects.length) && videoArt) form.set("output_format", "png");
      payload = form;
    } else {
      headers.set("Content-Type", "application/json");
      payload = JSON.stringify({ ...fields, n: 1, ...(videoArt || privatePath ? {output_format:"png"} : {}) });
    }
    generationAttempts++;
    res = await fetch("https://api.openai.com/v1/images/" + (edit ? "edits" : "generations"), {
      method: "POST", headers, body: payload,
    });
    body = await res.json().catch(() => ({}));
    if (res.ok) {
      const b64 = body?.data?.[0]?.b64_json;
      const remote = body?.data?.[0]?.url;
      let candidate: Uint8Array;
      if (b64) candidate = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      else if (remote) {
        const downloaded = await fetch(remote);
        if (!downloaded.ok) return { ok: false, status: 502, error: "Could not download generated image" };
        candidate = new Uint8Array(await downloaded.arrayBuffer());
      } else return { ok: false, status: 502, error: "No image returned" };

      if (reviewLayout) {
        const error = await verifyVideoFrame(key, "data:image/png;base64," + (b64 ?? Buffer.from(candidate).toString("base64")), fetch, whiteboard);
        if (error) {
          if (!rerollRejectedFrame(error, generationAttempts)) return { ok: false, status: 422, error };
          await options?.beforeLayoutRetry?.();
          rerolled = true;
          defect = error;
          continue;
        }
      }
      bytes = candidate;
      break;
    }
    // A re-roll preserves model, quality and references but corrects layout. A timeout or
    // provider error after dispatch is not a confirmed layout rejection.
    if (rerolled || (reviewLayout && generationAttempts >= maxLayoutAttempts)) break;
    const attempt = providerFailures++;
    const em = String(body?.error?.message ?? "");
    if ((res.status === 404 || res.status === 400) && /does not exist|not found|verified|access/i.test(em)) {
      const next = IMAGE_MODELS[IMAGE_MODELS.indexOf(model) + 1];
      if (next) { model = next; continue; }
    }
    if (privatePath || (res.status !== 429 && res.status < 500)) break;
    if (attempt === 3) break;
    const ra = Number(res.headers.get("retry-after")) || 0;
    await new Promise((r) => setTimeout(r, Math.max(ra * 1000, 1500 * 2 ** attempt) + Math.random() * 500));
  }
  if (!res || !res.ok) {
    const msg = body?.error?.message || body?.message || body?.error || `HTTP ${res?.status}`;
    return { ok: false, status: res?.status ?? 502, error: String(msg) };
  }

  if (!bytes) return { ok: false, status: 502, error: "No image accepted" };

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const path = privatePath ?? `${prefix}/${Date.now()}-${crypto.randomUUID()}.png`;
  if (privatePath) requirePng(bytes);
  const { error } = await admin.storage.from(bucket).upload(path, bytes, { contentType: "image/png", upsert: false });
  if (error) return { ok: false, status: 500, error: `Saving image failed: ${error.message}` };
  if (privatePath) {
    const {data,error} = await admin.storage.from(bucket).createSignedUrl(path, 3600);
    if (error || !data) return {ok:false,status:500,error:"Could not open the saved image"};
    return {ok:true,url:data.signedUrl};
  }
  return { ok: true, url: admin.storage.from(bucket).getPublicUrl(path).data.publicUrl };
}
