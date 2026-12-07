import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { expect, it, vi } from "vitest";
import { frameChainChapter } from "../../supabase/functions/_shared/characterFrameChain";
import type { DirectedChapter } from "../../supabase/functions/_shared/automaticDirection";

const schemaSource = readFileSync("supabase/functions/_shared/automaticDirectionSchema.ts", "utf8")
  .replace(/^import .*;\n/gm, "").replace(/export const /g, "const ");
const schemaCode = ts.transpile(schemaSource, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
const schemas = new Function("z", schemaCode + "\nreturn { directedChapterSchema, sceneSchema };")(z) as {
  directedChapterSchema: z.ZodType<DirectedChapter>;
  sceneSchema: z.ZodTypeAny;
};
const plannerCode = ts.transpile(
  readFileSync("supabase/functions/generate-script/index.ts", "utf8").replace(/^import .*;\n/gm, ""),
  { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
);

function installPlanner(provider: ReturnType<typeof vi.fn>) {
  let handler: ((request: Request) => Promise<Response>) | undefined;
  new Function(
    "Deno", "z", "corsHeaders", "directedChapterSchema", "sceneSchema", "performanceBrief", "treatments", "fetch", "frameChainChapter", plannerCode,
  )(
    { env: { get: () => "test-only" }, serve: (fn: typeof handler) => { handler = fn; } },
    z, {}, schemas.directedChapterSchema, schemas.sceneSchema, "Performance", {}, provider, frameChainChapter,
  );
  if (!handler) throw new Error("Planner handler not installed");
  return handler;
}

function words(count: number) {
  return Array.from({ length: count }, (_, index) => `word${index + 1}`).join(" ");
}
function script(count: number) {
  return { sections: [{ section: "Story", text: words(count) }] };
}
function requestBody(body: unknown) {
  return new Request("https://test.invalid", { method: "POST", body: JSON.stringify(body) });
}
function providerOutputs(outputs: unknown[]) {
  return vi.fn().mockImplementation(async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(outputs.shift()) } }],
  })));
}

it("repairs a 229-word farm script to the 132-word ceiling for 60 seconds", async () => {
  const provider = providerOutputs([script(229), script(132)]);
  const handler = installPlanner(provider);
  const response = await handler(requestBody({
    characterScript: true, title: "A family farm", duration: "60 seconds", language: "English",
  }));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.sections[0].text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)).toHaveLength(132);
  expect(provider).toHaveBeenCalledTimes(2);
  const firstRequest = JSON.parse(provider.mock.calls[0][1].body);
  expect(firstRequest.messages[1].content).toContain("hard maximum of 132 spoken words");
  const repairRequest = JSON.parse(provider.mock.calls[1][1].body);
  expect(repairRequest.messages.at(-1).content).toContain("at most 132 spoken words");
});

it("rejects a script still above the 132-word ceiling after one repair", async () => {
  const provider = providerOutputs([script(229), script(133)]);
  const handler = installPlanner(provider);
  const response = await handler(requestBody({
    characterScript: true, title: "A family farm", duration: "60 seconds", language: "English",
  }));
  expect(response.status).toBe(502);
  expect((await response.json()).error).toContain("within 132 spoken words");
  expect(provider).toHaveBeenCalledTimes(2);
});

const scene = {
  id: "farm", layout: "Barn beside the pasture", materials: "Wood and earth", lighting: "Morning daylight",
  cast: [{ id: "farmer", appearance: "One farmer", position: "By the barn", facing: "Pasture" }],
  props: [], landmarks: [{ id: "barn", position: "West side" }],
};
const state = { farmer: { position: "By the barn", holder: "", visibility: "visible" } };
function chainedShot(line: string, index: number, duration: number) {
  return {
    line, purpose: "Show the farm story", visual: "Farmer beside the barn", action: "Farmer gestures",
    transition: "cut", duration,
    direction: {
      scene_id: "farm", camera: "Medium", start_pose: `Resting pose ${index}`, end_pose: `Gesturing pose ${index}`,
      movements: ["Raise one hand"], motion_prompt: "The farmer raises one hand", start_state: "By the barn",
      end_state: `After gesture ${index}`, continuity: "independent",
      chain: { camera_mode: "static", camera_end: "Medium", start: state, end: state, changes: { farmer: null } },
    },
  };
}

it("rejects an impossible 120-second chapter allowance before calling the planner", async () => {
  const provider = providerOutputs([]);
  const handler = installPlanner(provider);
  const response = await handler(requestBody({
    automatic: true, cameraMode: "static", parallelShots: true, shotLines: [words(40)],
    chapterSeconds: 120, sceneRecords: [scene], maxShots: 20,
  }));
  expect(response.status).toBe(400);
  expect((await response.json()).error).toContain("at least 24 short shots");
  expect(provider).not.toHaveBeenCalled();
});

it("repairs an 82-second one-shot collapse into the explicit 17–20 shot range", async () => {
  const lines = Array.from({ length: 20 }, (_, index) => words(index < 9 ? 12 : 11));
  const collapsed = { scenes: [], shots: [chainedShot(lines.join(" "), 0, 5)] };
  const repaired = {
    scenes: [],
    shots: lines.map((line, index) => chainedShot(line, index, index < 2 ? 5 : 4)),
  };
  const provider = providerOutputs([collapsed, repaired]);
  const handler = installPlanner(provider);
  const response = await handler(requestBody({
    automatic: true, cameraMode: "static", parallelShots: true, shotLines: lines,
    chapterSeconds: 82, sceneRecords: [scene], maxShots: 20,
  }));
  expect(response.status).toBe(200);
  const body = await response.json() as DirectedChapter;
  expect(body.shots).toHaveLength(20);
  expect(body.shots.reduce((total, shot) => total + shot.duration, 0)).toBe(82);
  expect(body.shots.every(shot => shot.line.length < 600)).toBe(true);
  expect(body.shots.map(shot => shot.line).join(" ")).toBe(lines.join(" "));
  expect(provider).toHaveBeenCalledTimes(2);
  const firstRequest = JSON.parse(provider.mock.calls[0][1].body);
  expect(firstRequest.messages[1].content).toContain("Plan exactly 20 shots (accepted range 17-20)");
  const repairRequest = JSON.parse(provider.mock.calls[1][1].body);
  expect(repairRequest.messages.at(-1).content).toContain("Return exactly 20 shots, never fewer than 17");
});
