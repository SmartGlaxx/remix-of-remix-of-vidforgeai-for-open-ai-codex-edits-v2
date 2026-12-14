import { Buffer } from "node:buffer";
import { singleFramePrompt, verifyVideoFrame } from "./videoFrameComposition.ts";
import { requirePng } from "./pngSignature.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { addImageReferences, imageStyleInstructions, type ImageStyleReference } from "./imageStyleReference.ts";

// OpenAI account image models; preserve low explainer / medium storyboard quality. Never use "high".
export const IMAGE_MODELS = ["gpt-image-2.5-flare", "gpt-image-2"];
export const IMAGE_MODEL = IMAGE_MODELS[0];
export const IMAGE_QUALITY = "medium";

export function openaiSize(aspectRatio: string) {
  return aspectRatio === "9:16" ? "1024x1536" : aspectRatio === "1:1" ? "1024x1024" : "1536x1024";
}

export type GenResult = { ok: true; url: string } | { ok: false; status: number; error: string };

export async function generateAndStore(prompt: string, aspectRatio: string, bucket: string, prefix: string, quality: "low" | "medium" = IMAGE_QUALITY, reference?: Blob, privatePath?: string, style?: ImageStyleReference): Promise<GenResult> {
  const key = Deno.env.get("OPENAI_API_KEY");
  if (!key) return { ok: false, status: 500, error: "Image generation is not configured" };

  const videoArt = bucket === "visuals" || bucket === "character-inputs";
  const brief = style ? imageStyleInstructions(style, Boolean(reference)) + "\n\n" + prompt : prompt;
  const imagePrompt = videoArt ? singleFramePrompt(brief) : brief.slice(0, 32000);
  let res: Response | null = null;
  let body: any = {};
  let model = IMAGE_MODELS[0];
  for (let attempt = 0; attempt < 6; attempt++) {
    const fields = { model, prompt: imagePrompt, size: openaiSize(aspectRatio), quality };
    const headers = new Headers({ Authorization: `Bearer ${key}` });
    let payload: FormData | string;
    if (reference || style) {
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) form.append(name, value);
      addImageReferences(form, reference, undefined, style);
      if (style && videoArt) form.set("output_format", "png");
      payload = form;
    } else {
      headers.set("Content-Type", "application/json");
      payload = JSON.stringify({ ...fields, n: 1, ...(videoArt || privatePath ? {output_format:"png"} : {}) });
    }
    res = await fetch("https://api.openai.com/v1/images/" + (reference || style ? "edits" : "generations"), {
      method: "POST", headers, body: payload,
    });
    body = await res.json().catch(() => ({}));
    if (res.ok) break;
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

  const b64 = body?.data?.[0]?.b64_json;
  const remote = body?.data?.[0]?.url;
  let bytes: Uint8Array;
  if (b64) bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  else if (remote) bytes = new Uint8Array(await (await fetch(remote)).arrayBuffer());
  else return { ok: false, status: 502, error: "No image returned" };

  if (videoArt) {
    const imageDataUrl = "data:image/png;base64," + (b64 ?? Buffer.from(bytes).toString("base64"));
    const error = await verifyVideoFrame(key, imageDataUrl);
    if (error) return { ok: false, status: 422, error };
  }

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
