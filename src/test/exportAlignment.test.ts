import { expect, it } from "vitest";
import { narrationAlignmentArgs, sceneTimingArgs } from "../../explainer-worker/exportQuality.mjs";

const metadata = (video: number, audio: number) => ({ streams: [
  { codec_type: "video", duration: String(video) },
  { codec_type: "audio", duration: String(audio) },
] });

it("pads the whiteboard's silent drawing hold without changing other formats", () => {
  expect(sceneTimingArgs("whiteboard", 9.6)).toEqual(["-af", "apad=whole_dur=9.6", "-shortest"]);
  expect(sceneTimingArgs("illustrated", 9.6)).toEqual([]);
  expect(sceneTimingArgs("whiteboard", 0)).toEqual([]);
});

it("preserves complete narration while holding a short picture's final frame", () => {
  const args = narrationAlignmentArgs(metadata(28, 30));
  expect(args).toContain("tpad=stop_mode=clone:stop_duration=2,trim=duration=30,setpts=PTS-STARTPTS");
  expect(args).not.toContain("-shortest");
});

it("removes surplus recorded picture after narration finishes", () => {
  expect(narrationAlignmentArgs(metadata(32, 30))).toContain("tpad=stop_mode=clone:stop_duration=0,trim=duration=30,setpts=PTS-STARTPTS");
});

it("avoids recompressing aligned exports and leaves invalid streams to inspection", () => {
  expect(narrationAlignmentArgs(metadata(30, 30.02))).toBeNull();
  expect(narrationAlignmentArgs({ streams: [] })).toBeNull();
});

// Exercise real encoded streams because FFmpeg filter ordering affects EOF timing.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspectExport } from "../../explainer-worker/exportQuality.mjs";
let hasFfmpeg = false;
try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); hasFfmpeg = true; } catch {}

it.skipIf(!hasFfmpeg).each([[1, 2.4], [2.4, 1]])("aligns actual encoded video %ss to narration %ss", (video, audio) => {
  const dir = mkdtempSync(join(tmpdir(), "export-alignment-"));
  try {
    const input = join(dir, "input.mp4"), output = join(dir, "output.mp4");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=teal:s=1280x720:r=30:d=${video}`,
      "-f", "lavfi", "-i", `sine=frequency=440:duration=${audio}`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", input]);
    const probe = (path: string) => JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", path], { encoding: "utf8" }));
    const before = probe(input);
    expect(() => inspectExport(before)).toThrow(/durations differ/);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", input, ...narrationAlignmentArgs(before)!, output]);
    const after = probe(output);
    expect(() => inspectExport(after)).not.toThrow();
    const streams = after.streams;
    expect(Math.abs(Number(streams.find((s: {codec_type: string}) => s.codec_type === "audio").duration) - audio)).toBeLessThan(0.05);
    expect(Math.abs(Number(streams.find((s: {codec_type: string}) => s.codec_type === "video").duration) - audio)).toBeLessThan(0.05);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
