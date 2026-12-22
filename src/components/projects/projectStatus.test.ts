import { expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { projectStatus } from "./ProjectsPage";

it("reads a video's library status and stage from its saved progress", () => {
  expect(projectStatus({ category: "explainer", progress: "" })).toMatchObject({ label: "Draft", share: 0 });
  expect(projectStatus({ category: "director", progress: "Not started" }).label).toBe("Draft");
  expect(projectStatus({ category: "director", progress: "Script in draft" })).toMatchObject({ label: "Scripting", share: 0.25 });
  expect(projectStatus({ category: "director", progress: "4 storyboard frames" })).toMatchObject({ label: "In progress", share: 0.75 });
  expect(projectStatus({ category: "director", progress: "3 shots directed" })).toMatchObject({ label: "In progress", share: 1 });
  expect(projectStatus({ category: "explainer", progress: "Video ready" })).toMatchObject({ label: "Export ready", tone: "ok" });
});
