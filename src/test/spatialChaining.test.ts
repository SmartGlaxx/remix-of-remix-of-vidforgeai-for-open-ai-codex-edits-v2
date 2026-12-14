import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import * as spatial from "../../supabase/functions/_shared/spatialChaining";
import * as delivery from "../../supabase/functions/_shared/narrationEmotion";
import * as narration from "../../supabase/functions/_shared/narrationPerformance";
import { sceneSchema, spatialSceneSchema, directedChapterSchema } from "../../supabase/functions/_shared/automaticDirectionSchema";
import { assertSpatialBoundary } from "../../supabase/functions/_shared/spatialBoundary";
import { spatialBoards } from "../../supabase/functions/_shared/spatialBoards";
import { prepareFilm, type PreparationServices } from "../../supabase/functions/_shared/filmPreparation";
import { frameChainBudget } from "../../supabase/functions/_shared/characterFrameChain";
import { validateDirectedChapter, sharesBoundary } from "../../supabase/functions/_shared/automaticDirection";
import { filmAnimationRequest } from "../../supabase/functions/_shared/filmAnimationRequest";
import type { Film, Shot } from "../../supabase/functions/_shared/filmEngine";
import { pendingExtraction, readyShots } from "../../supabase/functions/_shared/filmWorkflow";
import { continuityFades } from "../../supabase/functions/_shared/continuityTransition";

const scene = { id: "office", layout: "Open studio", lighting: "daylight", materials: "oak",
  cast: [], props: [], landmarks: [{ id: "wall", position: "behind desk" }] };
const lines = ["Mira walks in.", "Bo brings the mug.", "Mira reaches for it.",
  "Bo hands it over.", "Lina points at the calendar.", "Mira walks to Lina."];
const context = { story: lines.join(" ") };
const pose = (x: number, posture: string, holder: string | null = null): spatial.SpatialPose => ({
  x, y: .8, posture, depth: "midground", facing: "screen_right", visibility: "visible",
  holder, hand: holder ? "right" : null,
});
function fixture() {
  const components = ["Mira","Bo","Lina","blue mug","calendar"].map((name,i) => ({
    id: "comp_0" + (i+1), name, visual_spec: ["short red coat, curls","tall navy suit, bald","green dress, braids","ceramic","paper"][i],
    kind: i < 3 ? "character" : i === 3 ? "prop" : "landmark", initial: pose([.1,.5,.8,.52,.9][i], "upright", i === 3 ? "comp_02" : null),
  }));
  const move = (id: number, verb: string, x: number, action: string, owner: string | null = null) =>
    ({ component_id: "comp_0" + id, verb, target: pose(x, action, owner), action });
  return { master_components: components, shots: [
    [move(1,"walk",.2,"takes two strides"),move(1,"turn",.25,"turns toward Bo")],
    [move(2,"walk",.38,"paces left"),move(2,"gesture",.38,"extends arm toward Mira")],
    [move(1,"reach",.26,"reaches right hand"),move(2,"lower",.38,"bends elbow")],
    [move(4,"pass",.29,"Bo passes the mug to Mira","comp_01"),move(2,"walk",.58,"steps away")],
    [move(3,"turn",.8,"turns to Mira"),move(3,"gesture",.8,"points toward Friday")],
    [move(1,"walk",.46,"crosses the rug"),move(3,"walk",.68,"approaches Mira")],
  ].map((kinematic_movements,i) => ({ kinematic_movements, transition: i ? "continue" : "cut",
    camera: "wide", camera_end: "wide", camera_mode: "static", purpose: lines[i], emotion: "neutral" })) };
}
const compile = (raw = fixture()) => spatial.compileSpatial(raw, context, scene, lines, 30, "static");
function relabel(input: ReturnType<typeof fixture>, labels: string[]) {
  const aliases = new Map(input.master_components.map((c, i) => [c.id, labels[i]]));
  for (const c of input.master_components) {
    c.id = aliases.get(c.id)!;
    if (c.initial.holder) c.initial.holder = aliases.get(c.initial.holder)!;
  }
  for (const shot of input.shots) for (const move of shot.kinematic_movements) {
    move.component_id = aliases.get(move.component_id)!;
    if (move.target.holder) move.target.holder = aliases.get(move.target.holder)!;
  }
  return input;
}
const shotsFor = (plan = compile()) => plan.shots.map((shot,i): Shot => ({ ...shot,
  id:"shot-"+i, request_id:"request-"+i, index:i, chapter:0, state:"pending", image_path:"owner/ref.png" }));

it.each(["static", "automatic", "moving"] as const)("accepts same-view physical action through generate-script in %s mode", async mode => {
  const source = readFileSync("supabase/functions/generate-script/index.ts","utf8").replace(/^import .*;\n/gm,"");
  const code = ts.transpile(source, {target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.None});
  let handler!: (r: Request) => Promise<Response>;
  const provider = vi.fn(async (_: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    expect(body.response_format.json_schema.strict).toBe(true);
    const schema = body.response_format.json_schema.schema;
    if (schema.required.includes("master_components")) {
      expect(schema.properties.shots).toBeUndefined();
      expect(schema.properties.master_components).toMatchObject({minItems:3,maxItems:40});
      const roster=relabel(fixture(),["mira","bo","lina","mug","calendar"]);
      return Response.json({choices:[{message:{content:JSON.stringify({master_components:roster.master_components})}}]});
    }
    expect(schema.properties.master_components).toBeUndefined();
    expect(schema.properties.shots.items.properties.kinematic_movements).toMatchObject({minItems:0,maxItems:5});
    expect(body.messages[0].content).toContain("180-degree");
    const choreography=fixture();
    for(const shot of choreography.shots)shot.camera_mode="moving";
    return Response.json({choices:[{message:{content:JSON.stringify({shots:choreography.shots})}}]});
  });
  const env = { ...delivery, ...narration, ...spatial, z, sceneSchema, spatialSceneSchema, directedChapterSchema,
    treatments:{}, performanceBrief:"", corsHeaders:{}, fetch:provider,
    Deno:{env:{get:()=>"mock"},serve:(fn:typeof handler)=>{handler=fn;}} };
  new Function(...Object.keys(env),code)(...Object.values(env));
  const response = await handler(new Request("https://example.invalid",{method:"POST",body:JSON.stringify({
    automatic:true, cameraMode:mode, parallelShots:true, sceneRecords:[scene], shotLines:lines,
    chapterSeconds:30, maxShots:10, spatialContext:context,
  })}));
  expect(response.status).toBe(200);
  const plan = spatial.spatialResultSchema.parse(await response.json());
  expect(provider).toHaveBeenCalledTimes(2);
  expect(plan.shots.map(s=>s.line).join(" ")).toBe(context.story);
  expect(plan.shots.reduce((sum,s)=>sum+s.duration,0)).toBe(30);
  expect(plan.shots[1].direction.spatial.end_coordinates.comp_04.x).toBeCloseTo(.4);
  expect(plan.shots[3].direction.spatial.end_coordinates.comp_04.holder).toBe("comp_01");
  expect(plan.shots[5].direction.spatial.end_coordinates.comp_04.x).toBeCloseTo(.49);
  expect(plan.master_components[1]).toMatchObject({id:"comp_02",kind:"character",mobility:"free"});
  expect(plan.shots.every(s => s.direction.chain!.camera_mode === (mode === "moving" ? "moving" : "static"))).toBe(true);
});

it("normalizes matching view descriptions while preserving exact shared camera boundaries", () => {
  const raw = fixture();
  for (const shot of raw.shots) Object.assign(shot, {
    camera_mode: "moving", camera: "Wide   office", camera_end: " WIDE office ",
  });
  const plan = spatial.compileSpatial(raw, context, scene, lines, 30, "automatic");
  const first = plan.shots[0].direction;
  expect(first.chain).toMatchObject({ camera_mode: "static", camera_end: first.camera });
  expect(plan.shots[0].direction.spatial!.start_coordinates.comp_01.x).not.toBe(
    plan.shots[0].direction.spatial!.end_coordinates.comp_01.x,
  );
  for (let i = 1; i < plan.shots.length; i++) {
    expect(plan.shots[i].direction.camera).toBe(plan.shots[i-1].direction.chain!.camera_end);
  }
  expect(() => validateDirectedChapter(plan, 30, 6, undefined, [scene])).not.toThrow();
});

it("preserves a planned camera move and inherits it across a chapter boundary", () => {
  const raw = fixture();
  Object.assign(raw.shots[0], { camera_mode: "moving", camera: "Wide office", camera_end: "Medium desk" });
  for (const shot of raw.shots.slice(1)) Object.assign(shot, { camera: "Medium desk", camera_end: "Medium desk" });
  const plan = spatial.compileSpatial(raw, context, scene, lines, 30, "automatic");
  expect(plan.shots[0].direction.chain).toMatchObject({camera_mode:"moving",camera_end:"Medium desk"});
  const previous = shotsFor(plan).at(-1)!;
  const follow = fixture().shots[4];
  Object.assign(follow, { camera_mode: "moving", camera: "Stale wide", camera_end: "Medium desk" });
  const next = spatial.compileSpatial({shots:[follow]}, {...context, master_components:plan.master_components,
    previous_end:previous.direction!.spatial!.end_coordinates,previous_camera:"Medium desk"}, scene, ["Next."], 5, "automatic");
  expect(next.shots[0].direction.chain).toMatchObject({camera_mode:"static",camera_end:"Medium desk"});
  expect(next.shots[0].direction.camera).toBe("Medium desk");
  expect(() => validateDirectedChapter(next,5,1,previous,[scene])).not.toThrow();
});

it("allows camera movement while subject poses hold", () => {
  const raw = frozenFixture();
  Object.assign(raw.shots[0], { camera_mode: "moving", camera_end: "medium" });
  const plan = spatial.compileSpatial(raw, context, scene, lines, 30, "moving");
  const first = plan.shots[0].direction;
  expect(first.spatial.kinematic_movements).toEqual([]);
  expect(first.spatial.end_coordinates).toEqual(first.spatial.start_coordinates);
  expect(first.chain.camera_end).toBe("medium");
  const { pairs } = spatialBoards("owner", shotsFor(plan));
  expect(pairs[0].start).not.toBe(pairs[0].end);
});

it("assigns IDs once and rewrites initial holders, movement actors and handoff targets together", () => {
  const raw = relabel(fixture(), ["MIRA", "comp_2", "Lina", "blue_mug", "wall_calendar"]);
  raw.shots[0].kinematic_movements[0].component_id = " mira ";
  const original = structuredClone(raw);
  const plan = compile(raw);
  expect(plan).toEqual(compile());
  expect(raw).toEqual(original);
  expect(plan.master_components[3].initial.holder).toBe("comp_02");
  expect(plan.shots[3].direction.spatial!.kinematic_movements[0]).toMatchObject({
    component_id: "comp_04", target: { holder: "comp_01", hand: "right" },
  });
  for (let i = 1; i < plan.shots.length; i++) assertSpatialBoundary(
    plan.shots[i - 1].direction.spatial!.end_coordinates,
    plan.shots[i].direction.spatial!.start_coordinates,
  );
});

it("preserves a saved chapter roster even if a later response supplies a replacement", () => {
  const plan = compile();
  const prior = plan.shots.at(-1)!.direction;
  const raw = fixture();
  const shot = raw.shots[4];
  const next = spatial.compileSpatial({ master_components: [{ id: "intruder" }], shots: [shot] }, {
    ...context, master_components: plan.master_components,
    previous_end: prior.spatial!.end_coordinates, previous_camera: prior.chain!.camera_end,
  }, scene, ["Next."], 5, "static");
  expect(next.master_components).toEqual(plan.master_components);
  expect(next.shots[0].direction.spatial!.start_coordinates).toEqual(prior.spatial!.end_coordinates);
});

it("rejects ambiguous IDs and unresolved actors or holders without guessing an identity", () => {
  const duplicate = fixture();
  duplicate.master_components[1].id = " COMP_01 ";
  expect(() => compile(duplicate)).toThrow(/Duplicate component ID/);
  const unknownActor = fixture();
  unknownActor.shots[0].kinematic_movements[0].component_id = "missing";
  expect(() => compile(unknownActor)).toThrow(/Unknown component reference missing/);
  const unknownHolder = fixture();
  unknownHolder.shots[3].kinematic_movements[0].target.holder = "missing";
  expect(() => compile(unknownHolder)).toThrow(/Unknown component reference missing/);
});

it("reconciles a held object labeled as a landmark into a movable prop", () => {
  const raw = fixture();
  raw.master_components[3].kind = "landmark";
  const plan = compile(raw);
  expect(plan.master_components[3]).toMatchObject({id:"comp_04",kind:"prop",mobility:"free"});
  expect(plan.shots[3].direction.spatial!.end_coordinates.comp_04.holder).toBe("comp_01");
});

it("keeps characters movable when the provider calls their initial standing pose fixed", () => {
  const raw = fixture();
  Object.assign(raw.master_components[1],{mobility:"fixed"});
  Object.assign(raw.shots[1].kinematic_movements[0],{actor_id:"comp_02"});
  expect(compile(raw).master_components[1]).toMatchObject({id:"comp_02",kind:"character",mobility:"free"});
});

function calendarGesture() {
  const raw = fixture();
  const calendar = raw.master_components[4];
  Object.assign(calendar, {mobility:"fixed"});
  const move = raw.shots[4].kinematic_movements[1];
  // The provider aimed a gesture at the calendar instead of staging the person.
  Object.assign(move, {component_id:calendar.id,verb:"point",actor_id:"comp_03",interaction_target_id:null,
    target:{...calendar.initial,x:.05,posture:"points toward Friday"}});
  return raw;
}

it("stages the explicit actor when a gesture is mistakenly attached to a fixed interaction target", () => {
  const raw = calendarGesture();
  const original = structuredClone(raw);
  const plan = compile(raw);
  const beat = plan.shots[4].direction;
  expect(beat.spatial!.end_coordinates.comp_05).toEqual(raw.master_components[4].initial);
  expect(beat.spatial!.end_coordinates.comp_03).toMatchObject({x:.8,y:.8,posture:"points toward Friday"});
  expect(beat.spatial!.kinematic_movements[1]).toMatchObject({component_id:"comp_03",
    actor_id:"comp_03",interaction_target_id:"comp_05"});
  expect(beat.motion_prompt).toContain("Lina: point toward calendar");
  expect(raw).toEqual(original);
  expect(() => validateDirectedChapter(plan,30,6,undefined,[scene])).not.toThrow();
});

function doorFixture(explicit = true) {
  const raw = fixture();
  const door = raw.master_components[4];
  Object.assign(door,{name:"oak door",kind:"landmark",visual_spec:"hinged oak panel",
    initial:{...door.initial,posture:"closed"},...(explicit ? {mobility:"anchored"} : {})});
  raw.shots[4].kinematic_movements = ["partly open", "fully open"].map(posture => ({
    component_id:door.id,verb:"open",action:"Lina opens the door until it is "+posture,
    actor_id:"comp_03",interaction_target_id:null,target:{...door.initial,posture},
  }));
  return raw;
}

it.each([true,false])("opens a mounted door without translating its anchor (explicit mobility %s)", explicit => {
  const plan = compile(doorFixture(explicit));
  const d = plan.shots[4].direction.spatial!;
  expect(plan.master_components[4]).toMatchObject({kind:"prop",mobility:"anchored"});
  expect(d.end_coordinates.comp_05).toMatchObject({x:.9,y:.8,depth:"midground",posture:"fully open"});
  expect(plan.shots[5].direction.spatial!.start_coordinates.comp_05).toEqual(d.end_coordinates.comp_05);
});

it("rejects translated mounts and moving, carrying or impersonating truly fixed scenery", () => {
  const slide = doorFixture();
  slide.shots[4].kinematic_movements[0].target.x = .4;
  expect(() => compile(slide)).toThrow(/must keep its mount position/);
  const fixed = doorFixture();
  Object.assign(fixed.master_components[4],{mobility:"fixed"});
  expect(() => compile(fixed)).toThrow(/Fixed component comp_05 \(oak door\) cannot open/);
  const carry = doorFixture();
  Object.assign(carry.shots[4].kinematic_movements[0].target,{holder:"comp_03",hand:"right"});
  expect(() => compile(carry)).toThrow(/cannot be carried/);
  const actor = fixture();
  Object.assign(actor.master_components[4],{mobility:"fixed"});
  Object.assign(actor.shots[0].kinematic_movements[0],{actor_id:"comp_05"});
  expect(() => compile(actor)).toThrow(/cannot be a movement actor/);
});

it("requires an explicit actor when correcting a gesture at scenery", () => {
  const raw = calendarGesture();
  Object.assign(raw.shots[4].kinematic_movements[1],{actor_id:null});
  expect(() => compile(raw)).toThrow(/Fixed component.*specify the acting character/);
});

it("restricts later movement IDs to the saved movable roster and preserves saved roles", () => {
  const plan = compile(doorFixture());
  const schema = spatial.spatialWire(1,false,"static",plan.master_components);
  const move = schema.properties.shots.items.properties.kinematic_movements.items;
  expect(move.properties.component_id).toMatchObject({enum:expect.arrayContaining(["comp_05"])});
  expect(move.properties.actor_id).toMatchObject({anyOf:[{enum:["comp_01","comp_02","comp_03"]},{type:"null"}]});
  const fixedPlan = compile();
  const fixedSchema = spatial.spatialWire(1,false,"static",fixedPlan.master_components);
  expect(fixedSchema.properties.shots.items.properties.kinematic_movements.items.properties.component_id).toMatchObject({enum:expect.not.arrayContaining(["comp_05"])});
  const previous = fixedPlan.shots.at(-1)!.direction;
  const bad = fixture().shots[0];
  Object.assign(bad.kinematic_movements[0],{actor_id:"comp_05"});
  expect(() => spatial.compileSpatial({shots:[bad]}, {...context, master_components:fixedPlan.master_components,
    previous_end:previous.spatial!.end_coordinates,previous_camera:previous.chain!.camera_end},scene,["Next."],5,"static"))
    .toThrow(/Movement actor must be a character/);
  expect(fixedPlan.master_components[4]).toMatchObject({kind:"landmark",mobility:"fixed"});
});

it("canonicalizes actor and interaction-target IDs and rejects unknown references", () => {
  const raw = relabel(fixture(),["mira","bo","lina","mug","calendar"]);
  Object.assign(raw.shots[4].kinematic_movements[1],{actor_id:"lina",interaction_target_id:"calendar"});
  const d = compile(raw).shots[4].direction.spatial!;
  expect(d.kinematic_movements[1]).toMatchObject({actor_id:"comp_03",interaction_target_id:"comp_05"});
  Object.assign(raw.shots[4].kinematic_movements[1],{interaction_target_id:"nonexistent"});
  expect(() => compile(raw)).toThrow(/Unknown component reference nonexistent/);
});

it("preserves the full roster and camera across chapter boundaries and accepts more than 35 assets", () => {
  const input = fixture();
  for (let n=6;n<=45;n++) input.master_components.push({...input.master_components[4],id:"comp_"+String(n).padStart(2,"0"),name:"landmark "+n});
  const plan = compile(input);
  const prior = shotsFor(plan).at(-1)!;
  const next = spatial.compileSpatial({shots:[input.shots[1]]}, {...context, master_components:plan.master_components,
    previous_end:prior.direction!.spatial!.end_coordinates,previous_camera:"wide"},scene,["Next."],5,"static");
  expect(Object.keys(next.shots[0].direction.spatial!.start_coordinates)).toHaveLength(45);
  expect(()=>validateDirectedChapter(next,5,1,prior,[scene])).not.toThrow();
  expect(spatial.spatialWire(1,false,"static").required).toEqual(["shots"]);
});

it.each(["x","y","posture","depth","facing","holder","hand","visibility","missing"])("rejects even tiny boundary drift in %s", field=>{
  const shots=shotsFor();
  const start=shots[1].direction!.spatial!.start_coordinates;
  if(field==="missing") delete start.comp_04;
  else Object.assign(start.comp_04,{[field]:field==="x"||field==="y" ? start.comp_04.x+.00001 : "changed"});
  expect(()=>assertSpatialBoundary(shots[0].direction!.spatial!.end_coordinates,start)).toThrow();
  expect(()=>spatialBoards("owner",shots)).toThrow();
});

it("rejects invalid coordinates and unexplained handoffs while allowing idle gestures",()=>{
  expect(()=>compile(invalidHandoffFixture())).toThrow(/Undocumented/);
  const bad=fixture();
  bad.shots[0].kinematic_movements[0].target.x=1.2;
  expect(()=>compile(bad)).toThrow();
  const still=fixture();
  still.shots[0].kinematic_movements[0].action="stands thoughtfully";
  expect(compile(still).shots[0].direction.movements).toHaveLength(1);
  still.shots[0].kinematic_movements.pop();
  expect(compile(still).shots[0].direction.spatial!.kinematic_movements).toEqual([]);
});

it("carries grip forward through ordinary moves and changes it only on explicit prop actions", async () => {
  const raw = fixture();
  // Start with the mug on the desk, then have Bo pick it up before he walks.
  const mug = raw.master_components[3];
  mug.initial = pose(.52, "mug on the desk");
  const sheet = spatial.prepareSpatialRoster({ master_components: raw.master_components });
  const placement = ({ holder: _holder, hand: _hand, ...rest }: spatial.SpatialPose) => rest;
  const shots = raw.shots.map(shot => ({
    ...shot,
    kinematic_movements: shot.kinematic_movements.map(move => ({
      ...move, target: placement(move.target),
      grip: move.target.holder ? { holder: move.target.holder, hand: move.target.hand! } : null,
    })),
  }));
  shots[1].kinematic_movements.unshift({
    component_id: mug.id, verb: "lift", action: "Bo picks up the mug with his right hand",
    target: placement(pose(.52, "raised to chest")), grip: { holder: "comp_02", hand: "right" },
  });
  shots[2].kinematic_movements.push({
    component_id: mug.id, verb: "lower", action: "Bo lowers the mug toward Mira",
    target: placement(pose(.36, "lowered toward Mira")), grip: { holder: "comp_02", hand: "right" },
  });
  shots[5].kinematic_movements.push({
    component_id: mug.id, verb: "release", action: "Mira sets the mug on Lina's desk",
    target: placement(pose(.49, "on Lina's desk")), grip: { holder: "comp_01", hand: "right" },
  });
  const provider = vi.fn(async (_url: string, init: RequestInit) => {
    const { response_format } = JSON.parse(String(init.body));
    const schema = response_format.json_schema.schema;
    const move = schema.properties.shots.items.properties.kinematic_movements.items;
    expect(move.required).toContain("grip");
    expect(move.properties.target.required).not.toContain("holder");
    expect(move.properties.target.required).not.toContain("hand");
    return modelReply({ shots });
  });
  const response = await spatialHandler(provider)({ spatialContext: { ...context, master_components: sheet } });
  expect(response.status).toBe(200);
  expect(provider).toHaveBeenCalledOnce();
  const plan = spatial.spatialResultSchema.parse(await response.json());
  const poses = plan.shots.map(s => s.direction.spatial.end_coordinates[mug.id]);
  expect(poses.map(p => [p.holder, p.hand])).toEqual([
    [null, null], ["comp_02", "right"], ["comp_02", "right"],
    ["comp_01", "right"], ["comp_01", "right"], [null, null],
  ]);
  expect(poses[1].x).toBeCloseTo(.4);
  expect(plan.shots[1].direction.spatial.kinematic_movements[0].verb).toBe("grasp");
  expect(plan.shots.slice(1).every(shot => shot.transition === "continue")).toBe(true);
  assertSpatialBoundary(plan.shots[2].direction.spatial.end_coordinates, plan.shots[3].direction.spatial.start_coordinates);

  shots[3].kinematic_movements[0].verb = "lift";
  const withCut = spatial.compileSpatial({ shots }, { ...context, master_components: sheet }, scene, lines, 30, "static");
  expect(withCut.shots[3].transition).toBe("cut");
  expect(withCut.shots[3].direction.continuity_fallback).toBe(true);
  expect(withCut.shots[4].transition).toBe("continue");
});

it("keeps character motion with stray grip data and routes an explicit handoff to its named prop", async () => {
  const raw = fixture();
  const placement = ({ holder: _holder, hand: _hand, ...rest }: spatial.SpatialPose) => rest;
  const walk = raw.shots[1].kinematic_movements[0];
  Object.assign(walk, { target: placement(walk.target), grip: { holder: "comp_02", hand: "right" } });
  const pass = raw.shots[3].kinematic_movements[0];
  Object.assign(pass, {
    component_id: "comp_02", interaction_target_id: "comp_04",
    target: placement(pose(.99, "character pose")), grip: { holder: "comp_01", hand: "right" },
  });
  const sheet = spatial.prepareSpatialRoster({ master_components: raw.master_components });
  const provider = vi.fn(async () => modelReply({ shots: raw.shots }));
  const response = await spatialHandler(provider)({ spatialContext: { ...context, master_components: sheet } });
  expect(response.status).toBe(200);
  expect(provider).toHaveBeenCalledOnce();
  const plan = spatial.spatialResultSchema.parse(await response.json());
  expect(plan.shots[1].direction.spatial.end_coordinates.comp_02).toMatchObject({ x: .38, holder: null, hand: null });
  expect(plan.shots[1].direction.spatial.end_coordinates.comp_04.holder).toBe("comp_02");
  expect(plan.shots[3].direction.spatial.kinematic_movements[0]).toMatchObject({
    component_id: "comp_04", actor_id: "comp_02", verb: "pass", target: { holder: "comp_01", hand: "right" },
  });
  expect(plan.shots[3].direction.spatial.end_coordinates.comp_04.x).toBeCloseTo(.4);
  expect(plan.shots[3].transition).toBe("continue");

  Object.assign(pass, { interaction_target_id: null });
  expect(() => spatial.compileSpatial(raw, { ...context, master_components: sheet }, scene, lines, 30, "static"))
    .toThrow(/must target the prop/);
});

it("can place an unheld prop in reach without inventing a holder between shots", () => {
  const raw = fixture();
  const plan = compile(raw);
  const previous = plan.shots[4].direction;
  const prior = { ...previous.spatial!.end_coordinates, comp_04: pose(.42, "on the edge of the desk") };
  const move = {
    component_id: "comp_04", actor_id: "comp_01", interaction_target_id: null,
    verb: "release", action: "Mira sets the mug down", grip: null,
    target: { x: .49, y: .8, depth: "midground", facing: "screen_right", posture: "on the center of the desk", visibility: "visible" },
  };
  const follow = { master_components: plan.master_components, previous_end: prior, previous_camera: "wide" };
  const chapter = (x: number) => spatial.compileSpatial({
    shots: [{ ...raw.shots[5], kinematic_movements: [{ ...move, target: { ...move.target, x } }] }],
  }, { ...context, ...follow }, scene, ["Mira puts the mug on the desk."], 5, "static");
  const direction = chapter(.49).shots[0].direction;
  expect(direction.spatial!.kinematic_movements[0].verb).toBe("lower");
  expect(direction.motion_prompt).toContain("Picks up blue mug");
  expect(direction.spatial!.end_coordinates.comp_04).toMatchObject({ x: .49, holder: null, hand: null });
  assertSpatialBoundary(prior, direction.spatial!.start_coordinates);
  const cut = chapter(.99).shots[0];
  expect(cut.transition).toBe("cut");
  expect(cut.direction.spatial!.start_coordinates.comp_04).toMatchObject({ x: .99, holder: null });
});

it("gives an editorial cut its own opening while preserving ownership",()=>{
  const raw=fixture();
  Object.assign(raw.shots[4],{transition:"cut",camera:"medium"});
  const shots=shotsFor(compile(raw));
  const {unique,pairs}=spatialBoards("owner",shots);
  expect(unique).toHaveLength(8);
  expect(pairs[4].start).not.toBe(pairs[3].end);
  expect(shots[4].direction!.spatial!.start_coordinates.comp_04.holder).toBe("comp_01");
});
function setup(mode: "static" | "automatic" | "moving" = "static", raw = fixture()) {
  for (const shot of raw.shots) shot.camera_mode = "moving";
  const plan = spatial.compileSpatial(raw, context, scene, lines, 30, mode);
  const shots=shotsFor(plan);
  const film:Film={id:"film",owner_id:"owner",state:"preparing",seconds:30,image_path:"owner/ref.png",scenes:[scene],audio_mode:"uploaded",
    chapters:[{key:"chapter-0",state:"pending",indices:[0,1,2,3,4,5]}],narration:[],preparation:{
      phase:"frames",chapter:1,authorized:false,camera_mode:mode,schedule:"quality",parallel_shots:true,
      budget:frameChainBudget(30,true),spatial_version:1,master_components:plan.master_components }};
  const saved=new Set<string>();
  let active=0,peak=0;
  const draw=vi.fn(async (_source:string,target:string,_prompt:string)=>{
    active++; peak=Math.max(active,peak);
    await Promise.resolve(); active--;saved.add(target);
  });
  const services={
    load:async()=>({film,shots}),film:async(v:Partial<Film>)=>{Object.assign(film,v);},
    shot:async(id:string,v:Partial<Shot>)=>{Object.assign(shots.find(s=>s.id===id)!,v);},
    boardLimit:8,draw,exists:async(key:string)=>saved.has(key),frameDigest:async(key:string)=>key,
    review:async()=>({ identity:true,pose:true,camera:true,lighting:true,landmarks:true,props:true,feasible:true,
      issues:[],correction:"",offending_frame:"start" }),
  } as unknown as PreparationServices;
  return {film,shots,draw,services,peak:()=>peak};
}
it.each(["static", "automatic", "moving"] as const)("30s %s-camera rehearsal prepares seven boards and dispatches six LTX requests with five exact joins",async mode=>{
  const {film,shots,draw,services,peak}=setup(mode);
  for(let tick=0;tick<8 && film.state==="preparing";tick++) await prepareFilm(services);
  expect(film.state).toBe("draft");
  expect(draw).toHaveBeenCalledTimes(7);
  expect(peak()).toBe(6);
  expect(draw.mock.calls.slice(1).every(([source])=>source===film.preparation?.master_path)).toBe(true);
  expect(readyShots(shots,8,true)).toHaveLength(6);
  expect(pendingExtraction(shots,true)).toBeUndefined();
  const payloads=shots.map((shot,i)=>{
    const chain=shot.direction!.chain!;
    chain.first_frame={path:shot.board_start_path!,sha256:chain.boards!.start_sha256};
    if(i)expect(sharesBoundary(shot,shots[i-1])).toBe(true);
    return filmAnimationRequest(shot,"owner","uploaded",shots[i-1]);
  });
  expect(payloads.every(p=>p.spatial_frames===120 && p.require_end_frame && !p.audio_enabled)).toBe(true);
  expect(payloads[0].prompt).toContain("left [0.1,0.8] to left [0.2,0.8]");
  expect(payloads[0].prompt).toContain(mode === "moving" ? "Track the directed subject movement smoothly" : "Lock the camera, lens and background");
  for(let i=1;i<6;i++)expect(payloads[i].image_path).toBe(payloads[i-1].end_image_path);
});

it("prepares and dispatches a held pose using one image while retaining its exact continuation", async () => {
  const { film, shots, draw, services } = setup("moving", frozenFixture());
  for (let tick = 0; tick < 8 && film.state === "preparing"; tick++) await prepareFilm(services);
  expect(film.state).toBe("draft");
  expect(draw).toHaveBeenCalledTimes(6);
  const [held, next] = shots;
  const chain = held.direction!.chain!;
  chain.first_frame = { path: held.board_start_path!, sha256: chain.boards!.start_sha256 };
  const request = filmAnimationRequest(held, "owner", "uploaded");
  expect(request.image_path).toBe(request.end_image_path);
  expect(request.prompt).toContain("Hold the framing");
  expect(request.spatial_frames).toBe(120);
  expect(sharesBoundary(next, held)).toBe(true);
  expect(readyShots(shots, 8, true)).toHaveLength(6);
  next.board_end_path = next.board_start_path;
  expect(() => filmAnimationRequest(next,"owner","uploaded",held)).toThrow(/distinct reviewed images/);
});

it.each(["calendar", "door"] as const)("prepares and reviews a complete 30s %s interaction with unchanged shared joins",async subject=>{
  const {film,shots,draw,services}=setup("static",subject === "calendar" ? calendarGesture() : doorFixture());
  const review = vi.fn(services.review);
  services.review = review;
  for(let tick=0;tick<8 && film.state==="preparing";tick++) await prepareFilm(services);
  expect(film.state).toBe("draft");
  expect(draw).toHaveBeenCalledTimes(7);
  expect(readyShots(shots,8,true)).toHaveLength(6);
  if(subject === "door") {
    expect(review.mock.calls[0][1].props.find(p=>p.id==="comp_05")?.position).toContain("Fixed mount");
    expect(review.mock.calls[0][1].landmarks.find(p=>p.id==="comp_05")).toBeUndefined();
    expect(draw.mock.calls.some(call=>String(call[2]).includes("mount stays fixed"))).toBe(true);
  } else {
    expect(review.mock.calls[0][1].landmarks.find(p=>p.id==="comp_05")).toBeDefined();
  }
  shots.forEach((shot,i)=>{
    const chain=shot.direction!.chain!;
    chain.first_frame={path:shot.board_start_path!,sha256:chain.boards!.start_sha256};
    const payload=filmAnimationRequest(shot,"owner","uploaded",shots[i-1]);
    expect(payload.require_end_frame).toBe(true);
    if(i)expect(payload.image_path).toBe(shots[i-1].board_end_path);
  });
});
it("retains completed boards after a failed wave and blocks blind paid retries",async()=>{
  const {film,services,draw}=setup();
  await prepareFilm(services);
  draw.mockRejectedValueOnce(new Error("interrupted"));
  await expect(prepareFilm(services)).rejects.toThrow(/interrupted/);
  await expect(prepareFilm(services)).rejects.toThrow(/No automatic duplicate/);
  expect(Object.keys(film.preparation!.spatial_boards!)).toHaveLength(6);
  expect(draw).toHaveBeenCalledTimes(7);
});

it("plans a no-upload Quality draft before spending on the first group reference",async()=>{
  const {film,shots,services,draw}=setup();
  film.script=context.story;
  film.image_path="owner/awaiting-illustration.png";
  film.scenes=[];
  Object.assign(film.preparation!,{auto_reference:true,phase:"scene",chapter:0,master_components:undefined,
    narrated:true,expressive_narration:true,scene_narration:true});
  const generateReference=vi.fn(async (_key:string,_prompt:string)=>{});
  const plan=vi.fn(async (ctx:spatial.SpatialContext,_lines:string[],seconds:number,room:typeof scene)=>
    spatial.compileSpatial(fixture(),ctx,room,lines,seconds,"static"));
  Object.assign(services,{spatialPlan:plan,generateReference,narrate:async()=>5,
    install:async (_i:number,chapter:ReturnType<typeof compile>)=>shots.splice(0,shots.length,...shotsFor(chapter))});
  for(let i=0;i<22 && film.state==="preparing";i++) await prepareFilm(services);
  expect(film.state).toBe("draft");
  expect(plan).toHaveBeenCalledOnce();
  expect(plan.mock.invocationCallOrder[0]).toBeLessThan(generateReference.mock.invocationCallOrder[0]);
  expect(generateReference).toHaveBeenCalledOnce();
  expect(generateReference.mock.calls[0][1]).toContain("comp_03 Lina");
  expect(film.image_path).toBe(film.preparation?.master_path);
  expect(draw).toHaveBeenCalledTimes(6);
  expect(shots.every(shot=>shot.direction?.narration_frames===120)).toBe(true);
});

it("a corrected shared boundary forces both neighboring shots through review before approval",async()=>{
  const {film,shots,services,draw}=setup();
  const pass=services.review;
  let rejected=false;
  const review=vi.fn(async (...args:Parameters<typeof pass>)=>{
    const check=await pass(...args);
    if(args[0].index===1 && !rejected){
      rejected=true;
      return {...check,identity:false,issues:["Mug missing"],correction:"Restore mug"};
    }
    return check;
  });
  services.review=review;
  await prepareFilm(services);
  await prepareFilm(services);
  await expect(prepareFilm(services)).rejects.toThrow(/Mug missing/);
  const path=shots[0].board_end_path!;
  const p=film.preparation!;
  expect(p.spatial_rejections?.[path]).toBe("Restore mug");
  expect(p.task).toBe("spatial review");
  // This is the state written by confirmed Retry.
  p.spatial_revisions={[path]:{path:"owner/revised.png",correction:"Restore mug"}};
  p.task=null;
  await prepareFilm(services);
  await prepareFilm(services);
  await prepareFilm(services);
  expect(draw).toHaveBeenCalledTimes(8);
  expect(review.mock.calls.slice(6).map(([shot])=>shot.index)).toEqual([0,1]);
  expect(shots[0].board_end_path).toBe("owner/revised.png");
  expect(sharesBoundary(shots[1],shots[0])).toBe(true);
  expect(film.state).toBe("draft");
});

it("accepts one deliberate action and drops idle entries both before and after it",()=>{
 const raw=fixture();
 const active=raw.shots[0].kinematic_movements[0];
 const idle={...active,component_id:"comp_02",action:"stands watching",target:{...raw.master_components[1].initial}};
 raw.shots[0].kinematic_movements=[idle,active,idle];
 const plan=compile(raw);
 expect(plan.shots[0].direction.movements).toHaveLength(1);
 expect(plan.shots[0].direction.movements[0]).toMatch(/^1\./);
 expect(plan.shots[0].direction.spatial!.end_coordinates.comp_02).toEqual(raw.master_components[1].initial);
 assertSpatialBoundary(plan.shots[0].direction.spatial!.end_coordinates,plan.shots[1].direction.spatial!.start_coordinates);
});
it("accepts identical states with different JSON key order as an idle entry",()=>{
 const raw=fixture();
 const a=raw.master_components[1].initial;
 raw.shots[0].kinematic_movements.push({...raw.shots[0].kinematic_movements[0],component_id:"comp_02",
 target:Object.fromEntries(Object.entries(a).reverse()) as typeof a,action:"keeps watching"});
 expect(compile(raw).shots[0].direction.movements).toHaveLength(2);
});

function spatialHandler(provider: ReturnType<typeof vi.fn>) {
 const source=readFileSync("supabase/functions/generate-script/index.ts","utf8").replace(/^import .*;\n/gm,"");
 let handler!:(r:Request)=>Promise<Response>;
 const env={...delivery,...narration,...spatial,z,sceneSchema,spatialSceneSchema,directedChapterSchema,
  treatments:{},performanceBrief:"",corsHeaders:{},fetch:provider,
  Deno:{env:{get:()=>"mock"},serve:(fn:typeof handler)=>{handler=fn;}}};
 new Function(...Object.keys(env),ts.transpile(source,{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}))(...Object.values(env));
 return (extra:Record<string,unknown>={})=>handler(new Request("https://example.invalid",{method:"POST",body:JSON.stringify({
  automatic:true,cameraMode:"static",parallelShots:true,sceneRecords:[scene],shotLines:lines,
  chapterSeconds:30,maxShots:10,spatialContext:context,...extra})}));
}
const modelReply=(value:unknown)=>Response.json({choices:[{message:{content:JSON.stringify(value)}}]});
function frozenFixture() {
 const raw=fixture();const move=raw.shots[0].kinematic_movements[0];
 raw.shots[0].kinematic_movements=[{...move,target:{...raw.master_components[0].initial}}];
 return raw;
}
function invalidHandoffFixture() {
 const raw=fixture();
 const moves = raw.shots[3].kinematic_movements;
 moves.push({ ...moves[0], verb: "walk", target: pose(.5, "back with Bo", "comp_02") });
 return raw;
}
it("cuts only at a mismatched join and reuses the new ending for the next valid join", async () => {
 const raw = fixture();
 // This continuation assumes the receiving character already has the prop.
 raw.shots[3].kinematic_movements[0].verb = "lift";
 const provider = vi.fn(async () => modelReply({ shots: raw.shots }));
 const response = await spatialHandler(provider)({ spatialContext: {
   ...context, master_components: spatial.prepareSpatialRoster({ master_components: raw.master_components }),
 } });
 expect(response.status).toBe(200);
 expect(provider).toHaveBeenCalledOnce();
 const plan: ReturnType<typeof compile> = await response.json();
 expect(spatial.spatialResultSchema.safeParse(plan).success).toBe(true);
 expect(plan.shots.map(shot => shot.transition)).toEqual(["cut", "continue", "continue", "cut", "continue", "continue"]);
 expect(plan.shots[2].direction.spatial.end_coordinates.comp_04.holder).toBe("comp_02");
 expect(plan.shots[3].direction.spatial.start_coordinates.comp_04.holder).toBe("comp_01");
 expect(plan.shots[3].direction.continuity_fallback).toBe(true);
 expect(plan.shots[3].direction.camera).toBe(plan.shots[2].direction.camera);
 expect(plan.shots.map(shot => shot.line)).toEqual(lines);
 const { pairs } = spatialBoards("owner", shotsFor(plan));
 expect(pairs[3].start).not.toBe(pairs[2].end);
 expect(pairs[4].start).toBe(pairs[3].end);
 expect(continuityFades("fade_black", false, true)).toEqual({ fade_out: "black" });
 expect(continuityFades("fade_white", true, false)).toEqual({ fade_in: "white" });
 expect(continuityFades("cut", true, false)).toEqual({});
 expect(continuityFades("fade_black", false, false)).toEqual({});
});
it("starts a new shot for a required opening pose even when the camera is unchanged", () => {
 const raw = fixture();
 const next = raw.shots[4];
 Object.assign(next, {
   opening: [{ component_id: "comp_03", pose: pose(.7, "kneeling beside a desk") }],
 });
 const plan = compile(raw);
 expect(plan.shots.map(shot => shot.transition)).toEqual(["cut", "continue", "continue", "continue", "cut", "continue"]);
 expect(plan.shots[4].direction).toMatchObject({ camera: "wide", continuity_fallback: true });
 expect(plan.shots[4].direction.spatial!.start_coordinates.comp_03.posture).toBe("kneeling beside a desk");
 expect(() => validateDirectedChapter(plan, 30, 6, undefined, [scene])).not.toThrow();
});
it("uses the last opening pose for an aliased component without retrying the chapter", async () => {
  const raw = fixture();
  const first = raw.shots[0];
  Object.assign(first, {
    opening: [
      { component_id: " COMP_01 ", pose: pose(.16, "sitting") },
      { component_id: "comp_01", pose: pose(.18, "standing by the door") },
    ],
  });
  const sheet = spatial.prepareSpatialRoster({ master_components: raw.master_components });
  const provider = vi.fn(async () => modelReply({ shots: raw.shots }));
  const response = await spatialHandler(provider)({ spatialContext: { ...context, master_components: sheet } });
  expect(response.status).toBe(200);
  expect(provider).toHaveBeenCalledOnce();
  const plan = spatial.spatialResultSchema.parse(await response.json());
  expect(plan.shots[0].direction.spatial.start_coordinates.comp_01).toMatchObject({ x: .18, posture: "standing by the door" });
  expect(plan.shots[1].transition).toBe("continue");
  assertSpatialBoundary(plan.shots[0].direction.spatial.end_coordinates, plan.shots[1].direction.spatial.start_coordinates);
});
it("allows empty movement lists without buying a repair completion", async () => {
 const raw = frozenFixture();
 raw.shots[1].kinematic_movements = [];
 const provider = vi.fn(async () => modelReply({ shots: raw.shots }));
 const response = await spatialHandler(provider)({ spatialContext: {
   ...context, master_components: spatial.prepareSpatialRoster({ master_components: raw.master_components }),
 } });
 expect(response.status).toBe(200);
 expect(provider).toHaveBeenCalledOnce();
 const result = spatial.spatialResultSchema.parse(await response.json());
 expect(result.shots.slice(0,2).map(shot => shot.direction.spatial.kinematic_movements)).toEqual([[], []]);
});
it.each([false,true])("repairs an invalid handoff only while sufficient execution time remains (late %s)",async late=>{
 let clock=0;const now=vi.spyOn(Date,"now").mockImplementation(()=>clock);
 try {
  const provider=vi.fn(async (_:string,init:RequestInit)=>{
   const payload=JSON.parse(String(init.body));
   if(payload.response_format.json_schema.schema.properties.master_components) {
    clock=10000;return modelReply({master_components:fixture().master_components});
   }
   const attempt=provider.mock.calls.length;
   if(attempt===2){clock=late?110000:30000;return modelReply({shots:invalidHandoffFixture().shots});}
   expect(payload.messages.at(-1).content).toContain("Shot 4: Undocumented holder or hand change");
   return modelReply({patches:[{shot_index:3,kinematic_movements:fixture().shots[3].kinematic_movements}]});
  });
  const response=await spatialHandler(provider)();
  expect(response.status).toBe(late?502:200);
  expect(provider).toHaveBeenCalledTimes(late?2:3);
 } finally {now.mockRestore();}
});
it("uses only one repair when the corrected shot is still invalid",async()=>{
 const provider=vi.fn(async (_:string,init:RequestInit)=>{
  const payload=JSON.parse(String(init.body));
  return modelReply(payload.response_format.json_schema.schema.properties.master_components
   ? {master_components:fixture().master_components} : provider.mock.calls.length===3
     ? {patches:[{shot_index:3,kinematic_movements:invalidHandoffFixture().shots[3].kinematic_movements}]} : {shots:invalidHandoffFixture().shots});
 });
 const response=await spatialHandler(provider)();
 expect(response.status).toBe(502);expect(provider).toHaveBeenCalledTimes(3);
 expect((await response.json()).error).toContain("Shot 4: Undocumented holder or hand change");
});
it("ends a stalled repair within its ten-second timeout",async()=>{
 vi.useFakeTimers();
 try {
  const provider=vi.fn(async (_:string,init:RequestInit)=>{
   if(provider.mock.calls.length===1)return modelReply({master_components:fixture().master_components});
   if(provider.mock.calls.length===2)return modelReply({shots:invalidHandoffFixture().shots});
   return new Promise<Response>((_resolve,reject)=>init.signal!.addEventListener("abort",()=>reject(new DOMException("Timed out","AbortError"))));
  });
  const pending=spatialHandler(provider)();
  await vi.waitFor(()=>expect(provider).toHaveBeenCalledTimes(3));
  await vi.advanceTimersByTimeAsync(10001);
  const response=await pending;
  expect(response.status).toBe(502);expect(provider).toHaveBeenCalledTimes(3);
  expect((await response.json()).error).toContain("Shot 4: Undocumented holder or hand change");
 } finally {vi.useRealTimers();}
});
it("returns only the asset roster for the durable first pass",async()=>{
 const provider=vi.fn(async()=>modelReply({master_components:fixture().master_components}));
 const response=await spatialHandler(provider)({spatialRosterOnly:true});
 const result=await response.json();
 expect(response.status).toBe(200);expect(result.shots).toBeUndefined();
 expect(result.master_components).toHaveLength(5);expect(provider).toHaveBeenCalledOnce();
});
it("persists a roster checkpoint before buying chapter choreography",async()=>{
 const {film,shots,services}=setup();
 film.script=context.story;film.preparation={...film.preparation!,phase:"direction",chapter:0,master_components:undefined};
 const sheet=spatial.prepareSpatialRoster({master_components:fixture().master_components});
 const roster=vi.fn(async()=>sheet);
 const plan=vi.fn(async(_context:spatial.SpatialContext)=>compile());
 Object.assign(services,{spatialRoster:roster,spatialPlan:plan,install:vi.fn()});
 await prepareFilm(services);
 expect(roster).toHaveBeenCalledOnce();expect(plan).not.toHaveBeenCalled();
 expect(film.preparation.master_components).toEqual(sheet);expect(film.preparation.task).toBeNull();
 await prepareFilm(services);
 expect(roster).toHaveBeenCalledOnce();expect(plan).toHaveBeenCalledOnce();
 expect(plan.mock.calls[0][0]).toMatchObject({master_components:sheet});
 expect(shots).toHaveLength(6);
});
it("applies a small repair without changing story, camera or roster",()=>{
 const original=frozenFixture();const snapshot=structuredClone(original);
 const repaired=spatial.applySpatialRepair(original,{patches:[{shot_index:0,
  kinematic_movements:[fixture().shots[0].kinematic_movements[0]]}]},6);
 expect(compile(repaired as ReturnType<typeof fixture>).shots[0].direction.movements).toHaveLength(1);
 expect(original).toEqual(snapshot);
 expect(repaired.shots[1]).toEqual(original.shots[1]);
 expect(()=>spatial.applySpatialRepair(original,{patches:[{shot_index:0,line:"Change the story",
  kinematic_movements:[fixture().shots[0].kinematic_movements[0]]}]},6)).toThrow();
 expect(()=>spatial.applySpatialRepair(original,{patches:[{shot_index:8,
  kinematic_movements:[fixture().shots[0].kinematic_movements[0]]}]},6)).toThrow();
});
