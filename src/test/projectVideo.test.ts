import { expect, it } from "vitest";
import { formFromVideo, retryPlan, sameDraft, samePlanSignature } from "@/components/explainer/projectVideo";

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

it("recognizes manual undo and surrounding whitespace but still detects meaningful scene changes", () => {
  expect(sameDraft({title:"Banks",scene:{line:"Save now.",direction:{sound:"voice"}}}, {scene:{direction:{sound:"voice"},line:" Save now. "},title:"Banks "})).toBe(true);
  expect(sameDraft({direction:{sound:"voice"}}, {direction:{sound:"silence"}})).toBe(false);
  expect(sameDraft({line:"Save now."}, {line:"Spend now."})).toBe(false);
  expect(samePlanSignature(JSON.stringify(["Banks "," How banks work ","illustrated",30,"fast","happy",null]), JSON.stringify(["Banks","How banks work","illustrated",30,"fast","happy",null]))).toBe(true);
});

it("restores new Whiteboard lettering settings and defaults older saved options",()=>{
  const video={id:"saved",topic:"On the board",format:"whiteboard",seconds:60,state:"done",
    progress:"",error:null,created_at:"",output_path:null,whiteboard_options:{lettering:"marker"}};
  expect(formFromVideo(video,"whiteboard").form.whiteboardOptions).toMatchObject({lettering:"marker",fontFamily:"auto",textDensity:.3});
  expect(formFromVideo({...video,whiteboard_options:{lettering:"marker",fontFamily:"condensed",textDensity:.25}},"whiteboard").form.whiteboardOptions)
    .toMatchObject({lettering:"marker",fontFamily:"condensed",textDensity:.25});
  expect(formFromVideo(video,"illustrated").form).not.toHaveProperty("whiteboardOptions");
});
