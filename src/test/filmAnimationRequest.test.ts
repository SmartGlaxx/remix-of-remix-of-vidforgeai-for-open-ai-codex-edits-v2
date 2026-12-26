import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { filmAnimationRequest, pairedAnimationRequest } from "../../supabase/functions/_shared/filmAnimationRequest";
import { providerInput } from "../../supabase/functions/_shared/prunaContract";
import type { Shot } from "../../supabase/functions/_shared/filmEngine";
import { CHARACTER_CLIP_SECONDS, characterVideoInput, characterVideoResult } from "../../supabase/functions/_shared/characterVideo";

// Execute the actual endpoint schema with local Zod; no network or GPU calls.
const endpointSource = readFileSync("supabase/functions/character-animation/index.ts", "utf8");
const schemaSource = endpointSource.slice(endpointSource.indexOf("const schema ="), endpointSource.indexOf("const url ="));
const schemaCode = ts.transpile(schemaSource, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
const endpointSchema = new Function("z", "CHARACTER_CLIP_SECONDS", schemaCode + "\nreturn schema;")(z, CHARACTER_CLIP_SECONDS) as z.ZodType;
const submit = { action: "submit", request_id: "e710bbbe-7319-4e5a-b827-de1a32389be0", image_path: "owner/start.png", prompt: "Host waves", duration: 10 };

const shot: Shot = { id: "shot-1", request_id: "request-1", index: 0, chapter: 0, duration: 10, line: "Daniel sits down.", purpose: "Sit", visual: "Café", action: "Sit down and remain seated", transition: "cut", state: "pending", image_path: "owner/start.png", board_start_path: "owner/start.png", board_end_path: "owner/seated.png" };

it("sends the draft start and end paths through to LTX first_frame_url and last_frame_url", () => {
  const request = filmAnimationRequest(shot, "owner", "native");
  expect(request.image_path).toBe("owner/start.png");
  expect(request.end_image_path).toBe("owner/seated.png");
  const input = providerInput("ltx", request.duration, "https://frames.test/start.png", request.prompt, "https://frames.test/seated.png");
  expect(input).toMatchObject({ first_frame_url: "https://frames.test/start.png", last_frame_url: "https://frames.test/seated.png" });
});

it("anchors shot two on the extracted final frame, not its planned opening board", () => {
  const request = filmAnimationRequest({ ...shot, index: 1, transition: "continue", frame_path: "owner/actual-final.jpg", board_start_path: "owner/planned-opening.png", board_end_path: "owner/mug-raised.png" }, "owner", "native", shot);
  expect(request.image_path).toBe("owner/actual-final.jpg");
  expect(request.end_image_path).toBe("owner/mug-raised.png");
});

it("never submits a continuation without the previous video's final frame", () => {
  expect(() => filmAnimationRequest({ ...shot, transition: "continue" }, "owner", "native")).toThrow("Waiting for the preceding final frame");
});

it("omits a database-null ending frame from independent cut submissions", () => {
  const fromDatabase = { ...shot, board_end_path: null };
  const request = filmAnimationRequest(fromDatabase, "owner", "native");
  expect(request.image_path).toBe("owner/start.png");
  expect(JSON.parse(JSON.stringify(request))).not.toHaveProperty("end_image_path");
  expect(endpointSchema.parse(submit).end_image_path).toBeUndefined();
  expect(endpointSchema.safeParse({ ...request, request_id: submit.request_id, owner_id: "64d11fba-17f2-44ea-b78d-98d3fa0c3f07" }).success).toBe(true);
});

it("keeps both Character Animation keyframes while ignoring old native audio and model fields", () => {
  const parsed = endpointSchema.parse({ ...submit, end_image_path: "owner/seated.png", audio_enabled:true, model:"ltx" });
  expect(parsed).toEqual({...submit,end_image_path:"owner/seated.png"});
  const request = pairedAnimationRequest({ ...shot, duration: 5, index:1, transition:"continue",
    frame_path:"owner/actual-final.jpg", board_start_path:"owner/planned-opening.png" }, "owner");
  expect(request).toMatchObject({image_path:"owner/planned-opening.png",duration:10});
  expect(request.end_image_path).toBe("owner/seated.png");
  expect(request).not.toHaveProperty("audio_enabled");
  expect(characterVideoInput("https://frames.test/open.png", request.prompt, submit.request_id, 5, "https://frames.test/end.png"))
    .toEqual({image_url:"https://frames.test/open.png",end_image_url:"https://frames.test/end.png",prompt:request.prompt,duration_seconds:10,
      seed:0xe710bbbe,fps:24,image_strength:1,cpu_offload:true});
});

it("uses the next storyboard opening at a shared boundary without crossing a cut", () => {
  const next = { ...shot, transition:"continue" as const, board_start_path:"owner/next.png",
    direction:{continuity:"shared"} as Shot["direction"] };
  expect(pairedAnimationRequest(shot,"owner",next).end_image_path).toBe("owner/next.png");
  expect(pairedAnimationRequest(shot,"owner",{...next,transition:"cut"}).end_image_path).toBe("owner/seated.png");
  expect(pairedAnimationRequest({...shot,board_end_path:null},"owner").end_image_path).toBe("owner/start.png");
});

it("reads both saved legacy receipts and exact errors from completed provider jobs", () => {
  const error = "CUDA out of memory. Tried to allocate 224.00 MiB.";
  expect(characterVideoResult({status:"FAILED",error})).toEqual({error});
  expect(characterVideoResult({status:"COMPLETED",output:{status:"error",error}})).toEqual({error});
  expect(characterVideoResult({status:"COMPLETED",output:{output:{url:"https://r2.test/clip.mp4"}}}))
    .toEqual({url:"https://r2.test/clip.mp4"});
  expect(characterVideoResult({status:"COMPLETED",output:{video_url:"https://legacy.test/clip.mp4"}}))
    .toEqual({url:"https://legacy.test/clip.mp4"});
});
