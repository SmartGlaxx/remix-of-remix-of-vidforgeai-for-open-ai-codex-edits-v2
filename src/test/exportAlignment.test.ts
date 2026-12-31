import { expect, it } from "vitest";
import { whiteboardDurationError, whiteboardSceneTiming } from "../components/explainer/whiteboardTiming.mjs";
import { stitchWhiteboardClips } from "../../explainer-worker/whiteboardExport.mjs";
import { narrationAlignmentArgs, sceneTimingArgs, subtitleSrt } from "../../explainer-worker/exportQuality.mjs";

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

it("gives a whiteboard its full recorded duration and leaves transition and closing time outside speech", () => {
  const voice = 10.16;
  const timing = whiteboardSceneTiming(voice, { edit: { effect: "board_pan", seconds: .65 } }, true);
  expect(timing.narrationSeconds).toBe(voice);
  expect(timing.audioOffset).toBe(7 / 30);
  expect(timing.duration).toBe(318 / 30);
  expect(timing.duration - voice).toBeLessThanOrEqual(.5);
  expect(whiteboardSceneTiming(voice, { edit: { effect: "board_pan", seconds: .65 } }, false).audioOffset).toBe(0);
});

it("writes whiteboard subtitles over the natural voice and excludes silent scenes and transition time", () => {
  const first = whiteboardSceneTiming(10.16, {}, false);
  const second = whiteboardSceneTiming(9.92, { edit: { effect: "board_erase", seconds: 1.1 } }, true);
  const silent = whiteboardSceneTiming(2, {}, false, true);
  expect(subtitleSrt([
    {line:"First line", board_timing:first}, {line:"No voice", board_timing:silent}, {line:"Second line", board_timing:second},
  ], [first.duration, silent.duration, second.duration])).toBe(
    "1\n00:00:00,000 --> 00:00:10,160\nFirst line\n\n2\n00:00:11,100 --> 00:00:21,020\nSecond line\n");
});

it.skipIf(!hasFfmpeg)("blocks an overlong encoded Whiteboard file using its measured duration", () => {
  const dir = mkdtempSync(join(tmpdir(),"whiteboard-duration-gate-"));
  try {
    const file = join(dir,"overlong.mp4");
    execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=white:s=32x32:r=30:d=12",
      "-c:v","libx264","-pix_fmt","yuv420p",file]);
    const seconds = Number(execFileSync("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",file]));
    const gate = whiteboardDurationError({selected_duration_seconds:10,narration_seconds:10,final_duration_seconds:seconds},1);
    expect(gate).toMatch(/selected 10\.00s, narration 10\.00s, final 12\.00s/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

it.skipIf(!hasFfmpeg)("keeps narration at the intended times across AAC clip boundaries", async () => {
  const dir = mkdtempSync(join(tmpdir(), "whiteboard-stitch-"));
  try {
    const durations = [.8, .8, .8];
    for (const i of durations.keys()) {
      execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=white:s=160x90:r=30:d=0.8",
        "-f", "lavfi", "-i", "aevalsrc=if(between(t\\,0.25\\,0.55)\\,0.2*sin(2*PI*440*t)\\,0):s=48000:d=0.8",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", join(dir, i + ".mp4")]);
    }
    const output = join(dir, "proof.mp4");
    await stitchWhiteboardClips(dir, durations, output);
    const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", output, "-vn", "-ac", "1", "-ar", "48000", "-f", "s16le", "-"]);
    for (const i of durations.keys()) {
      const start = i * .8;
      const expected = start + .25;
      let at = Math.round((start + .1) * 48000);
      while (at < pcm.length / 2 && Math.abs(pcm.readInt16LE(at * 2)) < 1200) at++;
      expect(Math.abs(at / 48000 - expected)).toBeLessThan(.008);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
