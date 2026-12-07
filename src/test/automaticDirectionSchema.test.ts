import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { expect, it, vi } from "vitest";
import { prepareFilm, type PreparationServices } from "../../supabase/functions/_shared/filmPreparation";
import type { Film, Shot } from "../../supabase/functions/_shared/filmEngine";
import type { DirectedChapter } from "../../supabase/functions/_shared/automaticDirection";
import { validateDirectedChapter } from "../../supabase/functions/_shared/automaticDirection";
import { frameChainChapter } from "../../supabase/functions/_shared/characterFrameChain";

// Execute the deployed schema source with the installed version of Zod, not a copy.
const source = readFileSync("supabase/functions/_shared/automaticDirectionSchema.ts", "utf8")
  .replace(/^import .*;\n/gm, "").replace(/^export /gm, "");
const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
const schema = new Function("z", code + "\nreturn directedChapterSchema;")(z) as z.ZodType<DirectedChapter>;
const scene = { id: "desk", layout: "Desk by window", materials: "Wood", lighting: "Daylight", cast: [{ id: "host", appearance: "Cartoon host", position: "Chair", facing: "Desk" }], props: [], landmarks: [{ id: "window", position: "Left wall" }] };
const observeScene = new Function("z", code + "\nreturn normalizeObservedScene;")(z) as (
  input: { scene: Omit<typeof scene, "props"> & { props: unknown[] } },
) => { props: { id:string; position:string; owner:string; hand:string }[] };

it("records unheld props and explicitly offscreen props without inventing where they are", () => {
  const props = [
    { id:"cup", position:"Desk", owner:"", hand:"", in_opening:true },
    { id:"book", position:" ", owner:"", hand:"", in_opening:false },
  ];
  const observed = observeScene({scene:{ ...scene, props }});
  expect(observed.props).toEqual([
    { id:"cup", position:"Desk", owner:"", hand:"" },
    { id:"book", position:"Offscreen, position unknown from the opening image", owner:"", hand:"" },
  ]);
  expect(schema.safeParse({ ...chapter(), scenes:[observed] }).success).toBe(true);
});

it("still rejects a visible prop whose position is missing", () => {
  const props = [{id:"cup", position:" ", owner:"", hand:"", in_opening:true}];
  expect(() => observeScene({scene:{ ...scene, props }})).toThrow("position");
});

const nested = { body: "seated", hands: { left: "on desk" } };
function chapter(start: unknown = nested, end: unknown = nested) {
  return { scenes: [scene], shots: ["One", "Two", "Three"].map(line => ({ line, purpose: "Explain saving", visual: "Host at desk", action: "Blink", transition: "cut", duration: 10,
    direction: { scene_id: "desk", camera: "Medium", start_pose: start, end_pose: end, movements: ["Blink"], motion_prompt: "Host blinks", start_state: "At desk", end_state: "At desk", continuity: "independent" } })) };
}
it("converts nested start and end poses into labeled text through both validation passes", () => {
  const planned = schema.parse(chapter());
  const installed = schema.parse(planned);
  expect(installed.shots[0].direction.start_pose).toBe("body: seated; hands: left: on desk");
  expect(installed.shots[0].direction.end_pose).toBe("body: seated; hands: left: on desk");
});
it("preserves ordinary string poses", () => {
  const parsed = schema.parse(chapter("  seated  ", "standing"));
  expect(parsed.shots[0].direction.start_pose).toBe("seated");
  expect(parsed.shots[0].direction.end_pose).toBe("standing");
});

it("accepts 88 seconds for a 90-second target through the actual planner with complete narration", async () => {
  const lines = Array.from({ length: 9 }, (_, i) => `Saved narration sentence ${i + 1}.`);
  const plan = { scenes: [scene], shots: lines.map((line, i) => ({ ...chapter().shots[0], line, duration: i === 8 ? 8 : 10 })) };
  const plannerSource = readFileSync("supabase/functions/generate-script/index.ts", "utf8").replace(/^import .*;\n/gm, "");
  const plannerCode = ts.transpile(plannerSource, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
  let handler: ((request: Request) => Promise<Response>) | undefined;
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(plan) } }] })));
  new Function("Deno", "z", "corsHeaders", "directedChapterSchema", "sceneSchema", "performanceBrief", "treatments", "fetch", plannerCode)(
    { env: { get: () => "test-only-not-a-key" }, serve: (fn: typeof handler) => { handler = fn; } }, z, {}, schema, z.object({ id: z.string() }).passthrough(), "Performance", {}, fetchMock,
  );
  if (!handler) throw new Error("Planner handler not installed");
  const response = await handler(new Request("https://test.invalid", { method: "POST", body: JSON.stringify({ automatic: true, shotLines: lines, chapterSeconds: 90, sceneRecords: [scene], maxShots: 9 }) }));
  expect(response.status).toBe(200);
  const accepted = await response.json() as DirectedChapter;
  expect(accepted.shots.reduce((sum, shot) => sum + shot.duration, 0)).toBe(88);
  expect(accepted.shots.map(shot => shot.line).join(" ")).toBe(lines.join(" "));
  expect(accepted.shots.map(shot => shot.duration)).toEqual([10, 10, 10, 10, 10, 10, 10, 10, 8]);
  expect(() => validateDirectedChapter(accepted, 90, 9)).not.toThrow();
  expect(fetchMock).toHaveBeenCalledOnce();
});
it.each(["", "   ", {}, [], { body: "" }, { hands: {} }])("rejects empty pose descriptions %j", value => {
  expect(schema.safeParse(chapter(value)).success).toBe(false);
  expect(schema.safeParse(chapter("seated", value)).success).toBe(false);
});
it("rejects a missing start_pose instead of inventing it from the state", () => {
  const plan = chapter();
  delete (plan.shots[0].direction as Record<string, unknown>).start_pose;
  expect(schema.safeParse(plan).success).toBe(false);
});
it("rejects incomplete nested poses rather than dropping malformed parts", () => {
  expect(schema.safeParse(chapter({ body: "seated", hands: {} })).success).toBe(false);
});
it.each([true, false])("repairs missing first-shot start_pose once, accepting only complete repairs (%s)", async repairSucceeds => {
  const complete = chapter("Standing with left palm on desk, right hand at side", "Standing, right hand raised");
  const incomplete = structuredClone(complete);
  delete (incomplete.shots[0].direction as Record<string, unknown>).start_pose;
  const outputs = [incomplete, repairSucceeds ? complete : incomplete];
  const provider = vi.fn().mockImplementation(async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(outputs.shift()) } }],
  })));
  const plannerSource = readFileSync("supabase/functions/generate-script/index.ts", "utf8").replace(/^import .*;\n/gm, "");
  const plannerCode = ts.transpile(plannerSource, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
  let handler: ((request: Request) => Promise<Response>) | undefined;
  new Function("Deno", "z", "corsHeaders", "directedChapterSchema", "sceneSchema", "performanceBrief", "treatments", "fetch", plannerCode)(
    { env: { get: () => "test-only" }, serve: (fn: typeof handler) => { handler = fn; } }, z, {}, schema,
    z.object({ id: z.string() }).passthrough(), "Performance", {}, provider,
  );
  if (!handler) throw new Error("Planner handler not installed");
  const response = await handler(new Request("https://test.invalid", { method: "POST", body: JSON.stringify({
    automatic: true, shotLines: ["One", "Two", "Three"], chapterSeconds: 30, sceneRecords: [scene], maxShots: 3,
  }) }));
  expect(provider).toHaveBeenCalledTimes(2);
  for (const call of provider.mock.calls) {
    const request = JSON.parse(call[1].body);
    expect(request.response_format.type).toBe("json_schema");
    expect(request.response_format.json_schema.strict).toBe(true);
    const direction = request.response_format.json_schema.schema.properties.shots.items.properties.direction;
    expect(direction.required).toContain("start_pose");
    expect(direction.required).toContain("end_pose");
    expect(direction.properties.start_pose).toEqual({ type: "string" });
  }
  expect(response.status).toBe(repairSucceeds ? 200 : 502);
  if (repairSucceeds) {
    const result = await response.json() as DirectedChapter;
    expect(result.shots[0].direction.start_pose).toBe("Standing with left palm on desk, right hand at side");
    expect(result.shots.map(shot => shot.line)).toEqual(["One", "Two", "Three"]);
    expect(() => validateDirectedChapter(schema.parse(result), 30, 3)).not.toThrow();
  } else {
    expect((await response.json()).error).toContain("shots.0.direction.start_pose Required");
  }
});
it("rejects strings and labeled nested descriptions over 1800 characters", () => {
  expect(schema.safeParse(chapter("a".repeat(1801))).success).toBe(false);
  expect(schema.safeParse(chapter(nested, { body: "a".repeat(1800) })).success).toBe(false);
  expect(schema.safeParse(chapter("a".repeat(1800))).success).toBe(true);
});
it("requires both poses on chained plans and removes only null no-change entries", async () => {
  const lines = ["One", "Two", "Three", "Four", "Five", "Six"];
  const state = { host: { position: "Chair", holder: "", visibility: "visible" } };
  const plan = { scenes: [], shots: lines.map((line, index) => ({
    ...chapter("Seated with hands on desk", `Seated with right hand pointing ${index + 1}`).shots[0], line, duration: 5,
    direction: { ...chapter("Seated with hands on desk", `Seated with right hand pointing ${index + 1}`).shots[0].direction,
      chain: { camera_mode: "static", camera_end: "Medium", start: state, end: state, changes: { host: null } },
    },
  })) };
  const provider = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(plan) } }] })));
  const plannerSource = readFileSync("supabase/functions/generate-script/index.ts", "utf8").replace(/^import .*;\n/gm, "");
  const plannerCode = ts.transpile(plannerSource, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
  let handler: ((request: Request) => Promise<Response>) | undefined;
  new Function("Deno", "z", "corsHeaders", "directedChapterSchema", "sceneSchema", "performanceBrief", "treatments", "fetch", "frameChainChapter", plannerCode)(
    { env: { get: () => "test-only" }, serve: (fn: typeof handler) => { handler = fn; } }, z, {}, schema,
    z.object({ id: z.string() }).passthrough(), "Performance", {}, provider, frameChainChapter,
  );
  if (!handler) throw new Error("Planner handler not installed");
  const response = await handler(new Request("https://test.invalid", { method: "POST", body: JSON.stringify({
    automatic: true, cameraMode: "static", shotLines: lines, chapterSeconds: 30, sceneRecords: [scene], maxShots: 10,
  }) }));
  expect(response.status).toBe(200);
  const accepted = await response.json() as DirectedChapter;
  expect(accepted.shots[0].direction.start_pose).toBe("Seated with hands on desk");
  expect(accepted.shots[0].direction.chain?.changes).toEqual({});
  expect(accepted.shots.reduce((total, shot) => total + shot.duration, 0)).toBe(30);
  expect(provider).toHaveBeenCalledOnce();
  const request = JSON.parse(provider.mock.calls[0][1].body);
  const direction = request.response_format.json_schema.schema.properties.shots.items.properties.direction;
  expect(direction.required).toContain("start_pose");
  expect(direction.required).toContain("end_pose");
  expect(direction.properties.chain.properties.start.required).toEqual(["host"]);
});
it("advances prepare-only direction past nested poses without images or changing saved work and counters", async () => {
  const budget = { check_calls: 1, image_calls: 0, max_check_calls: 19, max_image_calls: 35, max_video_clips: 18 };
  const film: Film = { id: "fixture", owner_id: "owner", state: "preparing", seconds: 30, audio_mode: "native", script: "One Two Three", image_path: "owner/reference.png", scenes: [scene], narration: [], chapters: [{ key: "chapter-0", indices: [0, 1, 2], state: "pending" }], preparation: { phase: "direction", chapter: 0, authorized: false, task: null, shot_style: "cuts", image_policy: "paired", budget } };
  const shots: Shot[] = schema.parse(chapter()).shots.map((shot, index) => ({ ...shot, id: "shot-" + index, index, chapter: 0, request_id: "request-" + index, state: "pending", image_path: film.image_path ?? "" }));
  const before = structuredClone(film);
  const unexpected = vi.fn().mockRejectedValue(new Error("No provider operation allowed"));
  const install = vi.fn().mockResolvedValue(undefined);
  const services: PreparationServices = { load: async () => ({ film, shots }), film: async values => { Object.assign(film, values); }, shot: unexpected, script: unexpected, observe: unexpected,
    plan: async () => schema.parse({ ...chapter(), shots: chapter().shots.map((shot, i) => ({...shot, duration: i === 2 ? 8 : 10})) }), install, replan: unexpected, draw: unexpected, locate: unexpected, exists: unexpected, review: unexpected };
  await prepareFilm(services);
  expect(install).toHaveBeenCalledOnce();
  expect(install.mock.calls[0][1].shots.reduce((sum: number, shot: {duration:number}) => sum + shot.duration, 0)).toBe(28);
  expect(film.preparation).toMatchObject({ phase: "direction", chapter: 1, authorized: false, task: null, budget });
  expect([film.script, film.image_path, film.scenes, film.chapters]).toEqual([before.script, before.image_path, before.scenes, before.chapters]);
  expect(unexpected).not.toHaveBeenCalled();
});it("accepts an observed opening with no people, such as a plant growth cutaway", () => {
  const observed = observeScene({ scene: { ...scene, cast: [], props: [{ id:"seed_01", position:"In the soil", owner:"", hand:"", in_opening:true }] } });
  expect(observed.props.map(prop => prop.id)).toEqual(["seed_01"]);
  expect(schema.safeParse({ ...chapter(), scenes: [observed] }).success).toBe(true);
});
