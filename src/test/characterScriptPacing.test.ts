import { countSpokenWords, narrationTokens, performanceTagBrief } from "../../supabase/functions/_shared/narrationPerformance";
import { narrationEmotions, normalizeNarrationEmotion, emotionDirection, defaultDeliveryBrief } from "../../supabase/functions/_shared/narrationEmotion";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { expect, it, vi } from "vitest";
import { frameChainChapter } from "../../supabase/functions/_shared/characterFrameChain";
import type { DirectedChapter } from "../../supabase/functions/_shared/automaticDirection";

const schemaSource = readFileSync("supabase/functions/_shared/automaticDirectionSchema.ts", "utf8")
  .replace(/^import .*;\n/gm, "").replace(/export const /g, "const ");
const schemaCode = ts.transpile(schemaSource, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
const schemas = new Function("z", "narrationEmotions", schemaCode + "\nreturn { directedChapterSchema, sceneSchema };")(z, narrationEmotions) as {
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
    "countSpokenWords", "narrationTokens", "performanceTagBrief", "narrationEmotions", "normalizeNarrationEmotion", "emotionDirection", "defaultDeliveryBrief", "Deno", "z", "corsHeaders", "directedChapterSchema", "sceneSchema", "performanceBrief", "treatments", "fetch", "frameChainChapter", plannerCode,
  )(
    countSpokenWords, narrationTokens, performanceTagBrief, narrationEmotions, normalizeNarrationEmotion, emotionDirection, defaultDeliveryBrief, { env: { get: () => "test-only" }, serve: (fn: typeof handler) => { handler = fn; } },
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

it("extends the runtime when the script still exceeds the word ceiling after one repair", async () => {
  const provider = providerOutputs([script(229), script(133)]);
  const handler = installPlanner(provider);
  const response = await handler(requestBody({
    characterScript: true, title: "A family farm", duration: "60 seconds", language: "English",
  }));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({adjustedSeconds:70,wordCount:133,autoAdjusted:true});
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

it("rejects an 82-second chapter collapsed into one shot after a single completion", async () => {
  const lines = Array.from({ length: 20 }, (_, index) => words(index < 9 ? 12 : 11));
  const collapsed = { scenes: [], shots: [chainedShot(lines.join(" "), 0, 5)] };
  const provider = providerOutputs([collapsed]);
  const response = await installPlanner(provider)(requestBody({
    automatic: true, cameraMode: "static", parallelShots: true, shotLines: lines,
    chapterSeconds: 82, sceneRecords: [scene], maxShots: 20,
  }));
  expect(response.status).toBe(502);
  expect((await response.json()).error).toMatch(/^Chapter validation failed: shots\.0\.line .+; shots Use at least 17 short clips/);
  expect(provider).toHaveBeenCalledOnce();
  const firstRequest = JSON.parse(provider.mock.calls[0][1].body);
  expect(firstRequest.messages[1].content).toContain("Plan exactly 20 shots (accepted range 17-20)");
  const firstSchema = firstRequest.response_format.json_schema.schema;
  expect(firstSchema.properties.shots.items.properties.duration.enum).toEqual([2, 3, 4, 5]);
  expect(firstSchema.properties.shots.items.properties.direction.properties.chain.properties.camera_mode.enum).toEqual(["static"]);
});

it("locks a fixed moving camera and 2–5 second durations in the strict schema", async () => {
  const lines = Array.from({ length: 8 }, (_, index) => `The farmer explains step ${index + 1}.`);
  const shots = lines.map((line, index) => {
    const shot = chainedShot(line, index, index < 6 ? 4 : 3);
    return { ...shot, direction: { ...shot.direction, chain: {
      ...shot.direction.chain, camera_mode: "moving", camera_end: `Closer barn view ${index + 1}`,
    } } };
  });
  const provider = providerOutputs([{ shots }]);
  const response = await installPlanner(provider)(requestBody({
    automatic: true, cameraMode: "moving", parallelShots: true, shotLines: lines,
    chapterSeconds: 30, sceneRecords: [scene], maxShots: 10,
  }));
  expect(response.status).toBe(200);
  expect(provider).toHaveBeenCalledTimes(1);
  const request = JSON.parse(provider.mock.calls[0][1].body);
  const shotSchema = request.response_format.json_schema.schema.properties.shots.items.properties;
  expect(shotSchema.duration.enum).toEqual([2, 3, 4, 5]);
  expect(shotSchema.direction.properties.chain.properties.camera_mode.enum).toEqual(["moving"]);
  // 30 seconds needs at least six 5-second clips; the draft allows ten.
  expect(request.response_format.json_schema.schema.properties.shots.minItems).toBe(6);
  expect(request.response_format.json_schema.schema.properties.shots.maxItems).toBe(10);
  expect(request.messages[1].content).toContain('return exactly "moving"; this selected mode is fixed for every shot');
});

it("reports exactly which fixed camera mode was violated", async () => {
  const lines = ["The farmer walks forward.", "The farmer points to the barn."];
  const shots = lines.map((line, index) => chainedShot(line, index, 5));
  const provider = providerOutputs([{ shots }]);
  const response = await installPlanner(provider)(requestBody({
    automatic: true, cameraMode: "moving", parallelShots: true, shotLines: lines,
    chapterSeconds: 10, sceneRecords: [scene], maxShots: 4,
  }));
  expect(response.status).toBe(502);
  expect((await response.json()).error).toContain('use the selected "moving" camera mode instead of "static"');
  expect(provider).toHaveBeenCalledOnce();
});

it("plans a Mixed soil cutaway as a view of the observed windowsill", async () => {
  const windowsill = {
    id: "windowsill", layout: "A green bean pot on the windowsill", materials: "Ceramic and soil", lighting: "Daylight",
    cast: [{ id: "gardener", appearance: "One gardener in a green sleeve", position: "By the pot", facing: "Pot" }],
    props: [{ id: "pot", position: "On the windowsill", owner: "", hand: "" }],
    landmarks: [{ id: "window", position: "Behind the pot" }],
  };
  const positions = {
    gardener: { position: "By the pot", holder: "", visibility: "visible" },
    pot: { position: "On the windowsill", holder: "", visibility: "visible" },
  };
  const lines = ["Water soaks into the soil.", "The seed absorbs water.", "Its coat splits.",
    "The first root grows down.", "The shoot moves up.", "The shoot reaches the light."];
  const shots = lines.map((line, index) => {
    const shot = chainedShot(line, index, 5);
    const camera = index === 0 ? "Windowsill overview" : "Macro cutaway inside the same pot";
    return { ...shot, visual: camera, direction: { ...shot.direction, scene_id: windowsill.id, camera,
      animation_priority: index === 0 ? 3 : 0, still_motion: "hold",
      chain: { ...shot.direction.chain, camera_end: camera, start: positions, end: positions,
        changes: { gardener: null, pot: null } } } };
  });
  const provider = vi.fn(async (_url: string, init: RequestInit) => {
    const schema = JSON.parse(String(init.body)).response_format.json_schema.schema;
    // With the old schema the provider could introduce a separate location
    // for the cutaway, reproducing the reported 502 on both attempts.
    const output = Object.prototype.hasOwnProperty.call(schema.properties, "scenes")
      ? { shots, scenes: [{ ...windowsill, id: "underground" }] }
      : { shots };
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(output) } }] }));
  });
  const response = await installPlanner(provider)(requestBody({
    automatic: true, cameraMode: "automatic", parallelShots: true, mixed: true,
    shotLines: lines, chapterSeconds: 30, sceneRecords: [windowsill], maxShots: 10,
  }));
  expect(response.status).toBe(200);
  expect(provider).toHaveBeenCalledTimes(1);
  const output = await response.json() as DirectedChapter;
  expect(output.scenes).toEqual([]);
  expect(output.shots.map(shot => shot.line)).toEqual(lines);
  expect(output.shots[1].direction).toMatchObject({ scene_id: "windowsill", camera: "Macro cutaway inside the same pot" });
  const schema = JSON.parse(String(provider.mock.calls[0][1].body)).response_format.json_schema.schema;
  expect(schema.required).toEqual(["shots"]);
  expect(schema.properties.shots.items.properties.direction.properties.scene_id.enum).toEqual(["windowsill"]);
});

it("still rejects a chained shot that names a different scene without replanning", async () => {
  const lines = ["The farmer walks to the barn.", "The farmer gestures toward the pasture."];
  const shots = lines.map((line, index) => chainedShot(line, index, 5));
  shots[1].direction.scene_id = "different_farm";
  const provider = providerOutputs([{ shots }]);
  const response = await installPlanner(provider)(requestBody({
    automatic: true, cameraMode: "automatic", parallelShots: true, shotLines: lines,
    chapterSeconds: 10, sceneRecords: [scene], maxShots: 4,
  }));
  expect(response.status).toBe(502);
  expect((await response.json()).error).toContain('use the reference scene "farm" instead of "different_farm"');
  expect(provider).toHaveBeenCalledOnce();
});

it("returns the validation issue after a slow first completion without buying a repair", async () => {
  let now = 0;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
  try {
    const provider = vi.fn(async () => {
      now += 71_000;
      return Response.json({ choices: [{ message: { content: '{"shots":[]}' } }] });
    });
    const response = await installPlanner(provider)(requestBody({
      automatic: true, cameraMode: "static", shotLines: ["The farmer opens the gate."],
      chapterSeconds: 30, sceneRecords: [scene], maxShots: 10,
    }));
    expect(response.status).toBe(502);
    expect((await response.json()).error).toMatch(/^Chapter validation failed: shots .+\. No video was submitted\.$/);
    expect(provider).toHaveBeenCalledTimes(1);
  } finally {
    clock.mockRestore();
  }
});

it("plans a seedling reveal and carries it through a hold without a second completion", async () => {
  const id = "stage_03_germinating_seedling";
  const hidden = { position:"behind planter", holder:"", visibility:"offscreen" };
  const shown = { ...hidden, visibility:"visible" };
  const lines = ["The seedling emerges.", "Its leaves unfold."];
  const shots = lines.map((line, i) => {
    const shot = chainedShot(line, i, 5);
    return { ...shot, transition: i ? "continue" : "cut", direction: { ...shot.direction,
      chain: { camera_mode:"static", camera_end:"Medium", start:{ ...state, [id]: hidden },
        updates:{ farmer:null, [id]: i ? null : {end:shown, cause:"The shoot grows above the planter rim."} } },
    } };
  });
  const provider = providerOutputs([{ shots }]);
  const reference = { ...scene, props:[{id, position:hidden.position, owner:"", hand:""}] };
  const response = await installPlanner(provider)(requestBody({
    automatic:true, cameraMode:"static", sceneRecords:[reference], shotLines:lines, chapterSeconds:10, maxShots:3,
  }));
  expect(response.status).toBe(200);
  expect(provider).toHaveBeenCalledTimes(1);
  const schema = JSON.parse(provider.mock.calls[0][1].body).response_format.json_schema.schema;
  const chain = schema.properties.shots.items.properties.direction.properties.chain;
  expect(chain.required).toContain("updates");
  expect(chain.properties.updates.properties[id].anyOf[1].required).toEqual(["end", "cause"]);
  const plan: DirectedChapter = await response.json();
  expect(plan.shots[0].direction.chain?.changes[id]).toBe("The shoot grows above the planter rim.");
  expect(plan.shots[1].direction.chain?.start[id]).toEqual(shown);
  expect(plan.shots[1].direction.chain?.end[id]).toEqual(shown);
});

it("plans Mixed scenes in different locations without requesting chained entity states", async () => {
  const locations = ["road", "house", "forest"];
  const lines = ["A car crosses the road.", "A house overlooks the lake.", "A tree shelters nesting birds."];
  const scenes = locations.map(id => ({...scene, id, layout:id, cast:[], props:[]}));
  const shots = lines.map((line, index) => {
    const shot = chainedShot(line, index, 10);
    const {chain, ...direction} = shot.direction;
    return {...shot, direction:{...direction, scene_id:locations[index], animation_priority:index ? 0 : 3, still_motion:"pan"}};
  });
  const provider = providerOutputs([{scenes, shots}]);
  const response = await installPlanner(provider)(requestBody({
    automatic:true, mixed:true, shotLines:lines, chapterSeconds:30, sceneRecords:[scene], maxShots:6,
  }));
  expect(response.status).toBe(200);
  expect(provider).toHaveBeenCalledTimes(1);
  const plan: DirectedChapter = await response.json();
  expect(plan.shots.map(shot => shot.direction.scene_id)).toEqual(locations);
  expect(plan.shots.map(shot => shot.line)).toEqual(lines);
  const request = JSON.parse(provider.mock.calls[0][1].body);
  const direction = request.response_format.json_schema.schema.properties.shots.items.properties.direction;
  expect(direction.properties.chain).toBeUndefined();
  expect(direction.required).toContain("animation_priority");
  expect(direction.properties.continuity.enum).toEqual(["independent"]);
  expect(request.messages[1].content).toContain("Choose subjects and locations freely");
});


it("reports the exact path for an invalid duration without changing that duration", async () => {
  const line = "The farmer opens the gate.";
  const provider = providerOutputs([{ scenes: [scene], shots: [chainedShot(line, 0, 11)] }]);
  const response = await installPlanner(provider)(requestBody({
    automatic: true, shotLines: [line], chapterSeconds: 10, sceneRecords: [scene], maxShots: 2,
  }));
  expect(response.status).toBe(502);
  expect((await response.json()).error).toMatch(/^Chapter validation failed: shots\.0\.duration .+\. No video was submitted\.$/);
  expect(provider).toHaveBeenCalledOnce();
});

it("plans 20-second narration with a 44-word ceiling", async () => {
  const provider = providerOutputs([script(44)]);
  const response = await installPlanner(provider)(requestBody({
    characterScript: true, title: "Pay yourself first", duration: "20 seconds", language: "English",
  }));
  expect(response.status).toBe(200);
  expect((await response.json()).sections[0].text).toBe(words(44));
  expect(JSON.parse(provider.mock.calls[0][1].body).messages[1].content).toContain("hard maximum of 44 spoken words");
  expect(provider).toHaveBeenCalledTimes(1);
});

it.each([
  {first:229,second:229,expected:115},
  {first:133,second:132,expected:60},
  {first:133,second:null,expected:70},
])("returns a complete script with runtime metadata (%j)",async ({first,second,expected})=>{
  const provider=providerOutputs([script(first),second===null ? {sections:[]} : script(second)]);
  const response=await installPlanner(provider)(requestBody({characterScript:true,title:"Detailed story",duration:"60 seconds"}));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({adjustedSeconds:expected,autoAdjusted:expected>60});
  expect(provider).toHaveBeenCalledTimes(2);
});
it("rejects a story requiring more than 30 minutes instead of clipping its runtime",async()=>{
  const sections=Array.from({length:4},()=>({section:"Act",text:words(1000)}));
  const provider=providerOutputs([{sections},{sections}]);
  const response=await installPlanner(provider)(requestBody({characterScript:true,title:"Long story",duration:"60 seconds"}));
  expect(response.status).toBe(502);
  expect((await response.json()).error).toContain("30-minute");
});
it("counts spoken words without performance cues when extending runtime",async()=>{
  const output={sections:[{section:"Story",text:"[sighs] <break time=\"0.8s\" /> "+words(133)}]};
  const provider=providerOutputs([output,output]);
  const response=await installPlanner(provider)(requestBody({characterScript:true,title:"Performance",duration:"60 seconds"}));
  expect(await response.json()).toMatchObject({wordCount:133,adjustedSeconds:70});
});
