import { useContext, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AuthContext } from "@/contexts/authState";
import { canAccessFeature } from "@/lib/tierEntitlements";
import FeatureGate, { usePlanTier } from "./FeatureGate";
import { Input } from "@/components/ui/input";
import { badgeText, maxLogoBytes, resolveWatermark, watermarkPositions, type WatermarkConfig } from "@/types/watermark";

const positions = { top_left: "Top left", top_right: "Top right", bottom_left: "Bottom left", bottom_right: "Bottom right" };

export function useWatermarkPreview(input: WatermarkConfig) {
  const tier = usePlanTier();
  const config = resolveWatermark(tier, input);
  const path = config.enabled ? config.logo_path : undefined;
  const [logo, setLogo] = useState<{ path: string; url?: string }>();
  useEffect(() => {
    if (!path) return;
    let active = true;
    void supabase.storage.from("film-media").createSignedUrl(path, 3600).then(({ data }) => {
      if (active) setLogo({ path, url: data?.signedUrl });
    });
    return () => { active = false; };
  }, [path]);
  return { ...config, logo_url: logo?.path === path ? logo?.url : undefined };
}

export function WatermarkOverlay({ watermark }: { watermark: WatermarkConfig }) {
  if (!watermark.enabled) return null;
  const right = watermark.position.endsWith("right"), bottom = watermark.position.startsWith("bottom");
  const text = watermark.type === "custom_text" && watermark.text ? watermark.text : badgeText;
  const fontSize = `${100 * watermark.scale / Math.max(4, Array.from(text).length * .58)}cqw`;
  return <div className="pointer-events-none absolute z-10" style={{
    opacity: watermark.opacity, [right ? "right" : "left"]: "2.5cqw", [bottom ? "bottom" : "top"]: "2.5cqw",
    width: watermark.type === "custom_logo" && watermark.logo_url ? `${watermark.scale * 100}%` : undefined,
    maxHeight: "25%", fontSize,
  }} aria-label="Watermark preview">
    {watermark.type === "custom_logo" && watermark.logo_url
      ? <img src={watermark.logo_url} alt="Custom watermark" className="max-h-[14cqw] w-full object-contain" />
      : <span className="whitespace-nowrap bg-black/45 px-[.4cqw] py-[.2cqw] text-white">{text}</span>}
  </div>;
}

async function pngLogo(file: File) {
  if (!["image/png", "image/svg+xml"].includes(file.type) || file.size > 3 * 1024 * 1024) {
    throw new Error("Choose a PNG or SVG under 3 MB.");
  }
  // Render SVG as an image in the browser, then upload only a bounded PNG.
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const factor = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * factor));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Logo conversion is unavailable.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const result = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
    if (!result || result.size > maxLogoBytes) throw new Error("Choose a simpler logo under 512 KB after PNG conversion.");
    return result;
  } finally { URL.revokeObjectURL(url); }
}

export default function WatermarkSettings({ config, onChange, resolution, onResolution, disabled }: {
  config: WatermarkConfig;
  onChange: (value: WatermarkConfig) => void;
  resolution?: "720p" | "4k";
  onResolution?: (value: "720p" | "4k") => void;
  disabled?: boolean;
}) {
  const tier = usePlanTier();
  const user = useContext(AuthContext)?.user;
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const active = resolveWatermark(tier, config);
  const locked = disabled || uploading;
  const editable = tier !== "free";
  const logo = canAccessFeature(tier, "custom_logo_watermark");
  const type = !editable || (config.type === "custom_logo" && !logo) ? "default_badge" : config.type;
  const display = useWatermarkPreview(config);
  async function upload(file?: File) {
    if (!file || !user || !logo) return;
    setUploading(true); setError("");
    try {
      const image = await pngLogo(file);
      const path = `${user.id}/watermark-${crypto.randomUUID()}.png`;
      const { error } = await supabase.storage.from("film-media").upload(path, image, { contentType: "image/png" });
      if (error) throw error;
      onChange({ ...config, type: "custom_logo", logo_path: path });
    } catch (error) { setError((error as Error).message); }
    finally { setUploading(false); }
  }
  return <section aria-label="Watermark & Branding" className="space-y-3 rounded-lg border p-3">
    <h3 className="font-semibold">Watermark &amp; Branding</h3>
    <div className="relative aspect-video max-w-xs overflow-hidden rounded-md bg-slate-900 [container-type:inline-size]" aria-label="Branding sample">
      <WatermarkOverlay watermark={display} />
    </div>
    {!editable && <p className="text-sm text-muted-foreground">Free exports include “{badgeText}”.</p>}
    <FeatureGate feature="remove_watermark"><label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={active.enabled} disabled={locked} onChange={e => onChange({ ...config, enabled: e.target.checked })} />Enable watermark
    </label></FeatureGate>
    {editable && <fieldset disabled={locked || !active.enabled} className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">Watermark type
        <select className="block w-full rounded-md border bg-background p-2" value={type} onChange={e => onChange({ ...config, type: e.target.value as WatermarkConfig["type"] })}>
          <option value="default_badge">Default badge</option><option value="custom_text">Custom handle</option>
          {logo && <option value="custom_logo">Custom logo</option>}
        </select>
      </label>
      <label className="space-y-1 text-sm">Position
        <select className="block w-full rounded-md border bg-background p-2" value={active.position} onChange={e => onChange({ ...config, position: e.target.value as WatermarkConfig["position"] })}>
          {watermarkPositions.map(position => <option key={position} value={position}>{positions[position]}</option>)}
        </select>
      </label>
      {type === "custom_text" && <label className="space-y-1 text-sm">Channel handle
        <Input value={config.text ?? ""} maxLength={41} placeholder="@channel" onChange={e => onChange({ ...config, text: e.target.value })} />
      </label>}
      {type === "custom_logo" && logo && <label className="space-y-1 text-sm">Logo file (PNG or SVG)
        <Input type="file" accept="image/png,image/svg+xml" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
      </label>}
      <label className="space-y-1 text-sm">Opacity · {Math.round(active.opacity * 100)}%
        <input className="block w-full" type="range" min={0.1} max={1} step={0.05} value={active.opacity}
          onChange={e => onChange({ ...config, opacity: Number(e.target.value) })} />
      </label>
      <label className="space-y-1 text-sm">Size · {Math.round(active.scale * 100)}%
        <input className="block w-full" type="range" min={0.05} max={0.25} step={0.01} value={active.scale}
          onChange={e => onChange({ ...config, scale: Number(e.target.value) })} />
      </label>
    </fieldset>}
    {tier === "starter" && <FeatureGate feature="custom_logo_watermark"><span /></FeatureGate>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {uploading && <p role="status" className="text-sm">Uploading logo…</p>}
    {onResolution && <FeatureGate feature="export_4k">
      <label className="block max-w-xs space-y-1 text-sm">Export resolution
        <select className="block w-full rounded-md border bg-background p-2" value={resolution} disabled={locked} onChange={e => onResolution(e.target.value as "720p" | "4k")}>
          <option value="720p">720p</option><option value="4k">4K (upscaled)</option>
        </select>
      </label>
    </FeatureGate>}
  </section>;
}
