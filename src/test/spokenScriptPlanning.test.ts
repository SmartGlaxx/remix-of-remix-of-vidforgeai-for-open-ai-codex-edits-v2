import { expect, it, vi } from "vitest";
import { prepareFilm, type PreparationServices } from "../../supabase/functions/_shared/filmPreparation";
import { assembleScript } from "../../supabase/functions/_shared/spokenScript";

// A nested writer response like the one that produced "[object Object]" narration.
const nestedSections = [
  { section: "HOOK", text: [{ speaker: "Host", dialogue: "Save one hundred dollars today." }, { speaker: "Host", line: { spoken: "Watch it grow." } }] },
  { section: "YEAR TWO", text: { lines: [{ speaker: "Host", text: "Interest earns interest." }] } },
];
const spoken = "Save one hundred dollars today. Watch it grow. Interest earns interest.";

function harness(script: string, phase: "script" | "direction") {
  const preparation = { phase, chapter: 0, task: null, authorized: false, shot_style: "cuts", image_policy: "paired", topic: "Compound interest",
    budget: { check_calls: 1, image_calls: 0, max_check_calls: 19, max_image_calls: 35, max_video_clips: 18 } };
  let film: any = { id: "f", owner_id: "o", state: "preparing", seconds: 20, script, image_path: "o/ref.png", chapters: [{ key: "chapter-0", indices: [0, 1], state: "pending" }], scenes: [{ id: "cafe" }], preparation };
  const shots: any[] = [0, 1].map(index => ({ id: "s" + index, index, chapter: 0, duration: 10, line: "", state: "pending" }));
  const planned: string[][] = [];
  const services = {
    load: async () => ({ film, shots }),
    film: async (values: any) => { film = { ...film, ...values }; },
    shot: vi.fn(), observe: vi.fn(), replan: vi.fn(), install: vi.fn(), draw: vi.fn(), locate: vi.fn(), exists: vi.fn(), review: vi.fn(),
    script: async () => ({script:assembleScript(nestedSections),adjustedSeconds:20}),
    plan: async (lines: string[]) => { planned.push(lines); throw new Error("stop after planning input"); },
  } as unknown as PreparationServices;
  return { services, planned, current: () => film };
}

it("sends only spoken words from a nested dialogue response to scene planning", async () => {
  const h = harness("", "script");
  await prepareFilm(h.services);
  expect(h.current().script).toBe(spoken);
  h.current().preparation = { ...h.current().preparation, phase: "direction" };
  await expect(prepareFilm(h.services)).rejects.toThrow("stop after planning input");
  const sent = h.planned[0].join(" ");
  expect(sent).toBe(spoken);
  expect(sent).not.toMatch(/\[object Object\]|Host|HOOK|YEAR TWO/);
});

it("refuses to plan scenes from a saved script that already contains object placeholders", async () => {
  const h = harness("[object Object],[object Object]", "direction");
  await expect(prepareFilm(h.services)).rejects.toThrow("missing spoken text");
  expect(h.planned).toHaveLength(0);
  expect(h.current().preparation.task).toBeNull();
});
