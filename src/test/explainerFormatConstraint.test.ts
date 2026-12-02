import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrations = readdirSync("drizzle/migrations")
  .filter(name => name.endsWith(".sql"))
  .sort();
const definitions = migrations.flatMap(name => {
  const sql = readFileSync(`drizzle/migrations/${name}`, "utf8");
  return [...sql.matchAll(/add constraint explainer_exports_format_check\s+check\s*\(format in\s*\(([^)]+)\)/gi)]
    .map(match => [...match[1].matchAll(/'([^']+)'/g)].map(value => value[1]));
});
const allowed = definitions.at(-1) ?? [];

describe("current explainer export format constraint", () => {
  it.each(["scientific", "parallax"])("accepts the new %s format", format => {
    expect(allowed).toContain(format);
  });
  it.each(["illustrated", "whiteboard", "comic", "silhouette", "papercut", "motiongraphics", "data", "kinetic", "maps"])("preserves %s exports", format => {
    expect(allowed).toContain(format);
  });
  it("does not enable unsupported formats", () => {
    expect(allowed).toHaveLength(11);
    expect(allowed).not.toContain("unknown");
  });
});