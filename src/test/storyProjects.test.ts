import { expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { projectPath, versionTitle } from "@/components/projects/storyProjects";
import { directorProgress, hasFilmContent } from "@/components/projects/DirectorProjects";

it("opens a Director project at its script and an Explainer project in its own studio", () => {
  expect(projectPath({ id: "abc", category: "director" })).toBe("/dashboard/script");
  expect(projectPath({ id: "abc", category: "explainer" })).toBe("/dashboard/explainer?project=abc");
});

it("only treats a device film with real work as worth keeping", () => {
  expect(hasFilmContent({})).toBe(false);
  expect(hasFilmContent({ visualStyle: "Cinematic", scriptSections: [] })).toBe(false);
  expect(hasFilmContent({ topic: "Mars" })).toBe(true);
  expect(hasFilmContent({ studioClips: [{}] })).toBe(true);
});

it("reports the furthest stage a Director film has reached", () => {
  expect(directorProgress({})).toBe("Not started");
  expect(directorProgress({ scriptSections: [{}] })).toBe("Script in draft");
  expect(directorProgress({ scriptSections: [{}], visualScenes: [{ imageUrl: "a" }, {}] })).toBe("1 storyboard frames");
  expect(directorProgress({ visualScenes: [{ imageUrl: "a" }], studioClips: [{}, {}] })).toBe("2 shots directed");
});

it("names a separately kept version after its project, counting up past names already used", () => {
  expect(versionTitle("Launch", ["Launch"])).toBe("Launch-2");
  expect(versionTitle("Launch", ["Launch", "launch-2", "Launch-3"])).toBe("Launch-4");
  // A copy of a copy continues the same series instead of becoming "Launch-2-2".
  expect(versionTitle("Launch-2", ["Launch", "Launch-2"])).toBe("Launch-3");
});
