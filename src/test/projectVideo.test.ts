import { expect, it } from "vitest";
import { formFromVideo, retryPlan } from "@/components/explainer/projectVideo";

const video = { id: "v", topic: "Banks", prompt: " How banks work ", seconds: 30, state: "attention", progress: "", error: null, created_at: "", output_path: null,
  voice_emotion: "happy", pacing: "fast", presenter_mode: "illustrated_host", host: "finance", music_config: { enabled: false },
  scenes: [
    { line: "One.", prompt: "A vault", label: "Vault", direction: { sound: "voice" }, saved: true, image: "o/v/1.png", audio: "o/v/1.mp3", clip_path: "o/v/1.mp4", wordTimings: [1] },
    { line: "Two.", prompt: "A teller", label: "Teller", image: "o/v/2.png" },
    { line: "Three.", prompt: "A loan", label: "Loan" },
  ] };

it("rebuilds an editable draft from a submitted video without the files production added", () => {
  const { form } = formFromVideo(video, "illustrated");
  expect(form).toMatchObject({ topic: "Banks", seconds: 30, pacing: "fast", emotion: "happy", mode: "illustrated_host", host: "finance", music: false });
  expect(form.manuscript?.scenes[0]).toEqual({ line: "One.", prompt: "A vault", label: "Vault", direction: { sound: "voice" } });
  // The manuscript counts as drafted for exactly this brief, so it is ready to generate again.
  expect(form.manuscript?.signature).toBe(JSON.stringify(["Banks", "How banks work", "illustrated", 30, "fast", "happy", null]));
});

it("counts what Retry keeps: finished scenes are reused, the rest are finished", () => {
  expect(retryPlan(video, 3)).toEqual({ total: 3, reused: 1, partial: 1, remaining: 2 });
});
