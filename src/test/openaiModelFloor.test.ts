import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(?:ts|tsx|js|mjs)$/.test(entry.name) ? [path] : [];
  });
}

describe("OpenAI model floor", () => {
  it("uses GPT-6.3 Astra or newer for every text and vision call", () => {
    const offenders = sourceFiles("supabase/functions").flatMap(file => {
      const source = readFileSync(file, "utf8");
      return [...source.matchAll(/(?:openai\/)?gpt-(\d+)(?:\.(\d+))?[a-z0-9.-]*/gi)]
        .filter(match => {
          const major = Number(match[1]);
          const minor = Number(match[2] ?? 0);
          return major < 6 || (major === 6 && minor < 3);
        })
        .map(match => `${file}: ${match[0]}`);
    });
    expect(offenders).toEqual([]);
  });

  it("does not allow social research to be downgraded by an environment override", () => {
    const source = readFileSync("supabase/functions/social-intelligence/research.ts", "utf8");
    expect(source).not.toContain("SOCIAL_RESEARCH_OPENAI_MODEL");
  });
});
