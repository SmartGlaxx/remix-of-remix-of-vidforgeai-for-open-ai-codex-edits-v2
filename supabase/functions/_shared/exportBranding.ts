import { Buffer } from "node:buffer";
import type { PlanTier } from "./tierEntitlements.ts";
import { ownedWatermarkLogo, maxLogoBytes, resolveWatermark, type RenderWatermark } from "./watermark.ts";
import { requirePng } from "./pngSignature.ts";

type LogoStorage = { from(bucket: string): { download(path: string): PromiseLike<{ data: Blob | null }> } };

export async function renderWatermark(storage: LogoStorage, owner: string, tier: PlanTier, input: unknown): Promise<RenderWatermark> {
  const { logo_path: path, logo_url: _url, ...config } = resolveWatermark(tier, input);
  if (!config.enabled || config.type !== "custom_logo") return config;
  if (path && ownedWatermarkLogo(path, owner)) {
    const { data } = await storage.from("film-media").download(path);
    if (data && data.size <= maxLogoBytes) {
      const bytes = new Uint8Array(await data.arrayBuffer());
      try {
        requirePng(bytes);
        const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const width = header.getUint32(16), height = header.getUint32(20);
        if (width && height && width <= 512 && height <= 512) {
          return { ...config, logo_png: Buffer.from(bytes).toString("base64") };
        }
      } catch { /* The branded fallback still protects the export. */ }
    }
  }
  return { ...config, type: "default_badge" };
}
