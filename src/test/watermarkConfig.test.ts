import { expect, it, vi } from "vitest";
import { defaultWatermark, exportResolution, resolveWatermark, watermarkCoordinates } from "../../supabase/functions/_shared/watermark";
import { renderWatermark } from "../../supabase/functions/_shared/exportBranding";
import { stitchEnvelope } from "../../supabase/functions/_shared/stitchContract";

const owner = "11111111-1111-4111-8111-111111111111";
const file = "22222222-2222-4222-8222-222222222222";
const handle = { enabled: false, type: "custom_text", text: "@channel", position: "top_left", opacity: 9, scale: 0.01 };

it("forces the badge for free plans and clamps Starter handle settings", () => {
  expect(resolveWatermark("free", handle)).toEqual(defaultWatermark);
  expect(resolveWatermark("starter", handle)).toEqual({
    enabled: true, type: "custom_text", text: "@channel", position: "top_left", opacity: 1, scale: 0.05,
  });
  expect(resolveWatermark("pro", handle).enabled).toBe(false);
  expect(resolveWatermark("premium", { ...handle, opacity: -1 }).opacity).toBe(0.1);
  expect(resolveWatermark("starter", { type: "custom_text", text: "@bad:syntax" }).type).toBe("default_badge");
});

it("places a watermark consistently in each corner", () => {
  expect(watermarkCoordinates("top_left", 1280, 720, 128, 40)).toEqual({ x: 32, y: 32 });
  expect(watermarkCoordinates("bottom_left", 1280, 720, 128, 40)).toEqual({ x: 32, y: 648 });
  expect(watermarkCoordinates("top_right", 1280, 720, 128, 40)).toEqual({ x: 1120, y: 32 });
  expect(watermarkCoordinates("bottom_right", 1280, 720, 128, 40)).toEqual({ x: 1120, y: 648 });
});

it("allows 4K only on the right plan and does not introduce a watermark into legacy envelopes", () => {
  expect(exportResolution("free", "3840x2160")).toBe("1920x1080");
  expect(exportResolution("starter", "2160x3840")).toBe("1080x1920");
  expect(exportResolution("pro", "3840x2160")).toBe("3840x2160");
  expect(stitchEnvelope({ video_clips: [] }).input.params).not.toHaveProperty("watermark");
  expect(stitchEnvelope({ video_clips: [], watermark: defaultWatermark }).input.params.watermark).toEqual(defaultWatermark);
});

it("never downloads arbitrary URLs or another owner's logo", async () => {
  const download = vi.fn();
  const storage = { from: () => ({ download }) };
  const bad = { type: "custom_logo", logo_path: `${file}/watermark-${file}.png`, logo_url: "https://external.invalid/logo.png" };
  expect((await renderWatermark(storage, owner, "pro", bad)).type).toBe("default_badge");
  expect((await renderWatermark(storage, owner, "starter", { ...bad, logo_path: `${owner}/watermark-${file}.png` })).type).toBe("default_badge");
  expect(download).not.toHaveBeenCalled();
});

it("adds animation cadence only for callers that select it", () => {
  expect(stitchEnvelope({ video_clips: [] }).input.params).not.toHaveProperty("animation_type");
  expect(stitchEnvelope({ video_clips: [], animation_type: "stop-motion" }).input.params.animation_type).toBe("stop-motion");
});
