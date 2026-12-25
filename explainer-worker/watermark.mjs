import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";

const run = promisify(execFile);

export async function brandExport(input, output, dir, { watermark, resolution, monochrome }) {
  const resize = resolution === "3840x2160";
  if (!watermark?.enabled && !resize) return false;
  const width = resize ? 3840 : 1280;
  const height = resize ? 2160 : 720;
  const filters = resize ? ["scale=3840:2160:flags=lanczos"] : [];
  const options = [];
  const margin = Math.round(width * 0.025);
  const right = watermark?.position?.endsWith("right"), bottom = watermark?.position?.startsWith("bottom");
  if (watermark?.enabled && watermark.type === "custom_logo" && watermark.logo_png) {
    const image = join(dir, "brand.png");
    await writeFile(image, Buffer.from(watermark.logo_png, "base64"));
    const base = filters.length ? `[0:v]${filters.join(",")}[base];[base]` : "[0:v]";
    const x = right ? `W-w-${margin}` : margin, y = bottom ? `H-h-${margin}` : margin;
    const palette = monochrome ? ",hue=s=0" : "";
    options.push("-i", image, "-filter_complex_threads", "1", "-filter_complex",
      `[1:v]scale=${Math.round(width * watermark.scale)}:${Math.round(height * 0.25)}:force_original_aspect_ratio=decrease,format=rgba,colorchannelmixer=aa=${watermark.opacity}[logo];${base}[logo]overlay=${x}:${y}:format=auto${palette}[v]`,
      "-map", "[v]");
  } else {
    if (watermark?.enabled) {
      const text = watermark.type === "custom_text" ? watermark.text : "Made with VidForge AI";
      await writeFile(join(dir, "brand.txt"), text, "utf8");
      const x = right ? `w-tw-${margin}` : margin, y = bottom ? `h-th-${margin}` : margin;
      const size = Math.round(width * watermark.scale / Math.max(4, Array.from(text).length * 0.58));
      filters.push(`drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:textfile=brand.txt:expansion=none:fontsize=${size}:fontcolor=white@${watermark.opacity}:box=1:boxcolor=black@${watermark.opacity * 0.45}:boxborderw=${Math.round(width * 0.004)}:x=${x}:y=${y}`);
    }
    options.push("-vf", filters.join(","), "-map", "0:v:0");
  }
  await run("ffmpeg", ["-loglevel", "error", "-y", "-i", input, ...options,
    "-map", "0:a?", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", output], { cwd: dir });
  return true;
}
