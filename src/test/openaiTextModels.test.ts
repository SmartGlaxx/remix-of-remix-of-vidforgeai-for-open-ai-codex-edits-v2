import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Owner rule: every OpenAI text or vision call uses gpt-6.3-astra, never an older model.
const roots = ["supabase/functions", "explainer-worker", "runpod-deploy", "src"];
const skip = /node_modules|\.test\.|\/test\/|\/dist\//;
const files = (dir: string): string[] => {
  try { statSync(dir); } catch { return []; }
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (skip.test(path + "/")) return [];
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx|mjs|js|py|json)$/.test(name) ? [path] : [];
  });
};

describe("OpenAI text models", () => {
  it("names no GPT text model other than gpt-6.3-astra", () => {
    const found = roots.flatMap(files).flatMap(path =>
      (readFileSync(path, "utf8").match(/\b(?:gpt-\d[\w.-]*|o[134](?:-mini|-pro)?\b(?=["'`]))/g) ?? [])
        .filter(model => !/^gpt-image|transcribe|tts/.test(model) && model !== "gpt-6.3-astra")
        .map(model => `${path}: ${model}`));
    expect(found).toEqual([]);
  });

  it("ignores saved environment overrides for the social model", () => {
    expect(readFileSync("supabase/functions/social-intelligence/research.ts", "utf8")).not.toContain("SOCIAL_RESEARCH_OPENAI_MODEL");
  });
});
