import { spawn, execFileSync } from "node:child_process";
import { open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { whiteboardFps } from "../src/components/explainer/whiteboardTiming.mjs";

export async function renderFilmClipFrames(page, scene, captions, output, format) {
  const video = output + "-picture.mp4";
  const audio = output + "-voice.wav";
  const ffmpeg = spawn("ffmpeg", [
    "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(whiteboardFps),
    "-c:v", "png", "-i", "pipe:0", "-an", "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", video,
  ], { stdio: ["pipe", "ignore", "pipe"] });
  let failure = "";
  let frames = 0;
  ffmpeg.stderr.setEncoding("utf8").on("data", chunk => { failure = (failure + chunk).slice(-1500); });
  ffmpeg.stdin.on("error", error => { failure ||= error.message; });
  const finished = new Promise((resolve, reject) => {
    ffmpeg.once("error", reject);
    ffmpeg.once("close", code => code === 0 ? resolve() : reject(new Error("Explainer frame encoding failed: " + failure)));
  });
  // Encoding can fail while Chromium is still loading or painting the scene.
  void finished.catch(() => {});
  try {
    await page.exposeFunction("writeWhiteboardFrame", base64 => new Promise((resolve, reject) => {
      ffmpeg.stdin.write(Buffer.from(base64, "base64"), error => {
        if (error) reject(new Error("Could not encode explainer frame: " + (failure || error.message)));
        else { frames++; resolve(); }
      });
    }));
    const result = await page.evaluate(({ scene, captions, format }) =>
      Studio.renderFilmFrames(scene, captions, globalThis.writeWhiteboardFrame, format), { scene, captions, format });
    ffmpeg.stdin.end();
    await finished;
    if (frames !== Math.round(result.timing.duration * whiteboardFps)) {
      throw new Error("The explainer frame count does not match the narration timeline.");
    }
    await writeFile(audio, Buffer.from(result.audio, "base64"));
    execFileSync("ffmpeg", [
      "-loglevel", "error", "-y", "-i", video, "-i", audio,
      "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-ar", "48000",
      "-movflags", "+faststart", "-f", "mp4", output,
    ]);
    return result.timing;
  } catch (error) {
    ffmpeg.kill();
    await finished.catch(() => {});
    throw error;
  }
}

// Decode each AAC clip on its own so encoder priming is removed at every
// boundary. Copy the picture and encode one continuous narration track.
export async function stitchWhiteboardClips(dir, durations, output) {
  const audio = join(dir, "whiteboard-pcm");
  const playlist = join(dir, "clips");
  const sampleRate = 48000;
  const pcm = await open(audio, "w");
  try {
    for (const [i, duration] of durations.entries()) {
      const samples = Math.round(duration * sampleRate);
      execFileSync("ffmpeg", [
        "-nostdin", "-loglevel", "error", "-i", join(dir, i + ".mp4"), "-map", "0:a:0",
        "-af", `aresample=${sampleRate},apad=whole_len=${samples},atrim=end_sample=${samples}`,
        "-ac", "2", "-f", "s16le", "pipe:1",
      ], { stdio: ["ignore", pcm.fd, "pipe"] });
    }
  } finally {
    await pcm.close();
  }
  await writeFile(playlist, durations.map((duration, i) => `file '${i}.mp4'\nduration ${duration}`).join("\n"));
  execFileSync("ffmpeg", [
    "-loglevel", "error", "-y", "-f", "concat", "-safe", "1", "-i", playlist,
    "-f", "s16le", "-ar", String(sampleRate), "-ac", "2", "-i", audio,
    "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output,
  ]);
}

export const maxWhiteboardMotionBytes = 30 * 1024 * 1024;

export async function storeWhiteboardMotion(response, destination) {
  if (Number(response.headers.get("content-length")) > maxWhiteboardMotionBytes) {
    throw new Error("The whiteboard motion clip exceeds 30 MB.");
  }
  const file = await open(destination, "w");
  let total = 0;
  try {
    if (!response.body) throw new Error("The whiteboard motion clip is empty.");
    for await (const chunk of response.body) {
      total += chunk.byteLength;
      if (total > maxWhiteboardMotionBytes) throw new Error("The whiteboard motion clip exceeds 30 MB.");
      await file.writeFile(chunk);
    }
  } finally {
    await file.close();
  }
  // Read only an MP4 video stream. A file uploaded with an MP4 name alone
  // does not qualify, and external media references must not be followed.
  const video = execFileSync("ffprobe", [
    "-v", "error", "-protocol_whitelist", "file", "-f", "mov", "-select_streams", "v:0",
    "-show_entries", "stream=width,height", "-of", "json", destination,
  ], { timeout: 10_000 }).toString();
  const { width, height } = JSON.parse(video).streams?.[0] ?? {};
  if (!(width > 0 && width <= 4096 && height > 0 && height <= 4096)) {
    throw new Error("The motion file needs a playable MP4 video stream at up to 4096 × 4096.");
  }
}

export function compositeWhiteboardMotion(board, motion, output, { audioOffset, duration }, monochrome = false) {
  const filter = "[1:v]setpts=PTS-STARTPTS,format=yuv420p,scale=420:480:force_original_aspect_ratio=decrease:force_divisible_by=2," +
    "pad=420:480:(ow-iw)/2:(oh-ih)/2:color=white,setsar=1" + (monochrome ? ",hue=s=0" : "") +
    `,setpts=PTS+${audioOffset}/TB[cutaway];[0:v][cutaway]overlay=844:120:eof_action=pass:repeatlast=0:` +
    `enable='gte(t,${audioOffset})'[picture]`;
  execFileSync("ffmpeg", [
    "-nostdin", "-loglevel", "error", "-y", "-i", board, "-protocol_whitelist", "file", "-f", "mov", "-i", motion,
    "-filter_complex_threads", "2", "-filter_complex", filter, "-map", "[picture]", "-map", "0:a:0", "-c:a", "copy",
    "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-t", String(duration), "-movflags", "+faststart", output,
  ], { timeout: 90_000 });
}
