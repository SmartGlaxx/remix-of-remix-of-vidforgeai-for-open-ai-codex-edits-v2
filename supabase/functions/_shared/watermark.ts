import { canAccessFeature, type PlanTier } from "./tierEntitlements.ts";

export const watermarkPositions = ["top_left", "top_right", "bottom_left", "bottom_right"] as const;
export interface WatermarkConfig {
  enabled: boolean;
  type: "default_badge" | "custom_text" | "custom_logo";
  text?: string;
  logo_url?: string;
  logo_path?: string;
  position: typeof watermarkPositions[number];
  opacity: number;
  scale: number;
}

export type RenderWatermark = Omit<WatermarkConfig, "logo_path" | "logo_url"> & { logo_png?: string };
export const badgeText = "Made with VidForge AI";
export const defaultWatermark: WatermarkConfig = {
  enabled: true, type: "default_badge", position: "bottom_right", opacity: 0.7, scale: 0.20,
};
export const maxLogoBytes = 512 * 1024;
const logoPattern = /^[0-9a-f-]{36}\/watermark-[0-9a-f-]{36}\.png$/;
export const ownedWatermarkLogo = (path: string, owner: string) => logoPattern.test(path) && path.startsWith(owner + "/");

function bounded(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

export function resolveWatermark(tier: PlanTier, input: unknown): WatermarkConfig {
  if (tier === "free" || !input || typeof input !== "object") return { ...defaultWatermark };
  const value = input as Partial<WatermarkConfig>;
  const text = typeof value.text === "string" ? value.text.trim() : "";
  const logo = typeof value.logo_path === "string" && logoPattern.test(value.logo_path) ? value.logo_path : undefined;
  const branding = value.type === "custom_text" && /^@[\p{L}\p{N}_.-]{1,40}$/u.test(text)
    ? { type: "custom_text" as const, text }
    : value.type === "custom_logo" && logo && canAccessFeature(tier, "custom_logo_watermark")
      ? { type: "custom_logo" as const, logo_path: logo }
      : { type: "default_badge" as const };
  return {
    ...branding,
    enabled: value.enabled !== false || !canAccessFeature(tier, "remove_watermark"),
    position: watermarkPositions.includes(value.position!) ? value.position! : defaultWatermark.position,
    opacity: bounded(value.opacity, 0.1, 1, defaultWatermark.opacity),
    scale: bounded(value.scale, 0.05, 0.25, defaultWatermark.scale),
  };
}

export function watermarkCoordinates(position: WatermarkConfig["position"], width: number, height: number, logoWidth: number, logoHeight: number) {
  const margin = Math.max(1, Math.round(width * 0.025));
  return { x: position.endsWith("left") ? margin : width - logoWidth - margin,
    y: position.startsWith("top") ? margin : height - logoHeight - margin };
}

export function exportResolution(tier: PlanTier, resolution?: string) {
  if (resolution && ["3840x2160", "2160x3840"].includes(resolution) && !canAccessFeature(tier, "export_4k")) {
    return resolution === "2160x3840" ? "1080x1920" : "1920x1080";
  }
  return resolution;
}
