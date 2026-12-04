import { readFileSync } from "node:fs";
import ts from "typescript";
import { z } from "zod";
import { expect, it, vi } from "vitest";
import { prepareFilm, type PreparationServices } from "../../supabase/functions/_shared/filmPreparation";
import type { Film, Shot } from "../../supabase/functions/_shared/filmEngine";
import type { DirectedChapter } from "../../supabase/functions/_shared/automaticDirection";

// Execute the deployed schema source with the installed version of Zod, not a copy.
const source = readFileSync("supabase/functions/_shared/automaticDirectionSchema.ts", "utf8")
  .replace(/^import .*;\n/gm, "").replace(/export const /g, "const ");
const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None });
const schema = new Function("z", code + "\nreturn directedChapterSchema;")(z) as z.ZodType<DirectedChapter>;
const scene = { id: "desk", layout: "Desk by window", materials: "Wood", lighting: "Daylight", cast: [{ id: "host", appearance: "Cartoon host", position: "Chair", facing: "Desk" }], props: [], landmarks: [{ id: "window", position: "Left wall" }] };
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
it.each(["", "   ", {}, [], { body: "" }, { hands: {} }])("rejects empty pose descriptions %j", value => {
  expect(schema.safeParse(chapter(value)).success).toBe(false);
  expect(schema.safeParse(chapter("seated", value)).success).toBe(false);
});
it("rejects strings and labeled nested descriptions over 1800 characters", () => {
  expect(schema.safeParse(chapter("a".repeat(1801))).success).toBe(false);
  expect(schema.safeParse(chapter(nested, { body: "a".repeat(1800) })).success).toBe(false);
  expect(schema.safeParse(chapter("a".repeat(1800))).success).toBe(true);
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
});