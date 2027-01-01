import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The database rejects any drafted scene field it does not list, so every field
// the story writer adds to a scene must be in the newest saved-video check.
const dir = "drizzle/migrations";
const newest = readdirSync(dir).filter(name => name.endsWith(".sql")).sort()
  .filter(name => readFileSync(`${dir}/${name}`, "utf8").includes("function public.validate_explainer_manuscript")).at(-1)!;
const sql = readFileSync(`${dir}/${newest}`, "utf8");

describe("saved-video manuscript check", () => {
  it("accepts the chapter narration fields the story writer adds to scenes", () => {
    for (const field of ["chapterIndex", "passageIndex", "narrationLead"]) expect(sql).toContain(`'${field}'`);
  });
  it("accepts only boolean whiteboard board continuation choices", () => {
    expect(sql).toContain("'boardContinue'");
    expect(sql).toContain("scene ? 'boardContinue'");
    expect(sql).toContain("jsonb_typeof(scene->'boardContinue') is distinct from 'boolean'");
  });
  it("accepts an optional whiteboard action of at most 240 characters", () => {
    expect(sql).toContain("'whiteboardAction'");
    expect(sql).toContain("scene ? 'whiteboardAction'");
    expect(sql).toContain("jsonb_typeof(scene->'whiteboardAction') not in ('string','null')");
    expect(sql).toContain("char_length(scene->>'whiteboardAction') > 240");
  });
  it("accepts a story draft with fewer scenes than the runtime budget", () => {
    expect(sql).toContain("story_draft->'sceneCount'");
    expect(sql).toContain("between 1 and budget");
  });
});
