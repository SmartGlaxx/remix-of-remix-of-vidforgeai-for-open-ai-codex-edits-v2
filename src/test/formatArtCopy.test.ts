import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("shared art direction copy", () => {
  it("keeps the backend copy identical to the app and export worker copy", () => {
    expect(readFileSync("supabase/functions/_shared/formatArt.mjs", "utf8"))
      .toBe(readFileSync("src/components/explainer/formatArt.mjs", "utf8"));
  });
});
