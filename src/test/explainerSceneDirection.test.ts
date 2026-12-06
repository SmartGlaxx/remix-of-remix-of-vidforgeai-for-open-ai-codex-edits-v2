import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { describe, expect, it, vi } from "vitest";
import { directingBrief, performanceBrief, paceBeats, treatments, resolveTreatment, reconcileSceneDirection } from "../../supabase/functions/_shared/explainerDirection";
import { pacingBrief } from "../../supabase/functions/_shared/explainerPacing";

const plannerSource = readFileSync("supabase/functions/generate-script/index.ts", "utf8").replace(/^import .*;\n/gm, "");
const plannerCode = ts.transpile(plannerSource, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
function fixture() {
  return {
    production: { genre: "Tutorial", audience: "Adults", language: "English", style: "Colored ink", arc: "Explain a lever", world: "One lever on a desk" },
    scenes: [{ line: "A lever lifts the load.", prompt: "Lever rests beside a block on a desk", endPrompt: "Lever raised with the block lifted", label: "Lever", transitionText: "Lever lifts the block",
      direction: { purpose: "Explain leverage", subject: "lever", location: "desk", before: "Lever resting", after: "Block lifted", treatment: "trace_across", focus: [0.2, 0.5], destination: [0.8, 0.5], seconds: 10, sound: "speech" } }],
  };
}
async function runPlanner(plans: unknown[]) {
  let handler: ((request: Request) => Promise<Response>) | undefined;
  const fetchMock = vi.fn();
  for (const plan of plans) fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(plan) } }] })));
  new Function("Deno", "z", "corsHeaders", "directingBrief", "performanceBrief", "paceBeats", "treatments", "resolveTreatment", "reconcileSceneDirection", "pacingBrief", "fetch", plannerCode)(
    { env: { get: () => "test-only-not-a-key" }, serve: (fn: typeof handler) => { handler = fn; } },
    z, {}, directingBrief, performanceBrief, paceBeats, treatments, resolveTreatment, reconcileSceneDirection, pacingBrief, fetchMock,
  );
  if (!handler) throw new Error("Planner handler not installed");
  const response = await handler(new Request("https://test.invalid", { method: "POST", body: JSON.stringify({ explainerBrief: "Explain a lever", sceneCount: 1, format: "illustrated" }) }));
  return { response, body: await response.json(), fetchMock };
}

describe("Explainer direction reconciliation through the actual planner", () => {
  it.each([undefined, null, "", "   "])("recovers scene zero opening from its existing prompt for %j", async before => {
    const plan = fixture();
    Object.assign(plan.scenes[0].direction, { before });
    const { response, body, fetchMock } = await runPlanner([plan]);
    expect(response.status).toBe(200);
    expect(body.scenes[0].direction.before).toBe(plan.scenes[0].prompt);
    expect(body.scenes[0].line).toBe("A lever lifts the load.");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("bounds oversized opening and ending descriptions without a second model call", async () => {
    const plan = fixture();
    plan.scenes[0].direction.before = "Lever rests on the desk. ".repeat(30);
    plan.scenes[0].direction.after = "Block is lifted above the desk. ".repeat(30);
    const { response, body, fetchMock } = await runPlanner([plan]);
    expect(response.status).toBe(200);
    for (const field of ["before", "after"]) {
      expect(body.scenes[0].direction[field].length).toBeGreaterThan(0);
      expect(body.scenes[0].direction[field].length).toBeLessThanOrEqual(350);
      expect(plan.scenes[0].direction[field as "before" | "after"].startsWith(body.scenes[0].direction[field])).toBe(true);
    }
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("recovers a blank ending from the saved ending composition", async () => {
    const plan = fixture();
    plan.scenes[0].direction.after = "";
    const { response, body } = await runPlanner([plan]);
    expect(response.status).toBe(200);
    expect(body.scenes[0].direction.after).toBe(plan.scenes[0].endPrompt);
  });
  it.each(["silence", undefined])("uses spoken narration to recover a scene mislabeled %j", async sound => {
    const plan = fixture();
    Object.assign(plan.scenes[0].direction, {sound});
    const {response,body,fetchMock} = await runPlanner([plan]);
    expect(response.status).toBe(200);
    expect(body.scenes[0].line).toBe("A lever lifts the load.");
    expect(body.scenes[0].direction.sound).toBe("speech");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("marks an intentionally silent scene as silent while leaving its line empty", async () => {
    const plan = fixture();
    plan.scenes[0].line = "";
    plan.scenes[0].direction.sound = "speech";
    const {response,body} = await runPlanner([plan]);
    expect(response.status).toBe(200);
    expect(body.scenes[0].direction.sound).toBe("silence");
  });
  it("reports a missing direction with the field and reason after repair", async () => {
    const plan = fixture();
    delete (plan.scenes[0] as Partial<typeof plan.scenes[0]>).direction;
    const {response,body,fetchMock} = await runPlanner([plan,plan]);
    expect(response.status).toBe(502);
    expect(body.error).toContain("scenes.0.direction");
    expect(body.error).toContain("complete direction");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("runs the same reconciliation on the single repair response", async () => {
    const first = fixture(), repair = fixture();
    first.scenes[0].direction.purpose = "";
    repair.scenes[0].direction.before = "";
    const { response, body, fetchMock } = await runPlanner([first, repair]);
    expect(response.status).toBe(200);
    expect(body.scenes[0].direction.before).toBe(repair.scenes[0].prompt);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("keeps valid directions unchanged", () => {
    const plan = fixture(), original = structuredClone(plan);
    reconcileSceneDirection(plan);
    expect(plan).toEqual(original);
  });
  it("clamps only finite numbers to schema coordinate and seconds bounds", () => {
    const plan = fixture();
    Object.assign(plan.scenes[0].direction, { focus: [-0.2, 1.2], destination: [2, -1], seconds: 90 });
    reconcileSceneDirection(plan);
    expect(plan.scenes[0].direction).toMatchObject({ focus: [0, 1], destination: [1, 0], seconds: 60 });
    plan.scenes[0].direction.seconds = 0;
    reconcileSceneDirection(plan);
    expect(plan.scenes[0].direction.seconds).toBe(1);
  });
  it.each([{ before: { body: "Lever" } }, { focus: ["0.5", 1] }, { seconds: "10" }, { purpose: "" }])("still rejects malformed direction %j after one repair", async invalid => {
    const plan = fixture();
    Object.assign(plan.scenes[0].direction, invalid);
    const { response, fetchMock } = await runPlanner([plan, plan]);
    expect(response.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("does not invent missing direction records or change narration", () => {
    const plan = { scenes: [{ prompt: "Lever", line: "Spoken words" }] };
    reconcileSceneDirection(plan);
    expect(plan.scenes[0]).toEqual({ prompt: "Lever", line: "Spoken words" });
  });
});
