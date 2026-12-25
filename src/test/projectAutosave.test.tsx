import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { flushProjectSaves, useProjectAutosave } from "@/components/projects/useProjectAutosave";

const updateProject = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const updateProjectOnLeave = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/components/projects/storyProjects", () => ({ updateProject, updateProjectOnLeave }));

it("writes a change that is still waiting when the user signs out or leaves the tab", async () => {
  const { rerender } = renderHook(({ patch }) => useProjectAutosave("project", patch, 60_000), { initialProps: { patch: { progress: "a" } } });
  rerender({ patch: { progress: "b" } });
  expect(updateProject).not.toHaveBeenCalled();
  await flushProjectSaves();
  expect(updateProject).toHaveBeenCalledWith("project", { progress: "b" });

  rerender({ patch: { progress: "c" } });
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
  // A closing tab cancels ordinary requests, so this save goes through the one that survives it.
  expect(updateProjectOnLeave).toHaveBeenCalledWith("project", { progress: "c" });
});

it("persists a chapter checkpoint after an earlier autosave so the older state cannot win", async () => {
  let finishEarlier!: () => void;
  updateProject.mockImplementationOnce(() => new Promise<void>(resolve => { finishEarlier = resolve; }));
  const persist = { current: undefined as ((patch: { progress: string }) => Promise<void>) | undefined };
  const { rerender } = renderHook(({ patch }) => useProjectAutosave("chapter-project", patch, 60_000, persist), { initialProps: { patch: { progress: "Outline" } } });
  rerender({ patch: { progress: "Older draft" } });
  const earlier = flushProjectSaves();
  const next = persist.current!({ progress: "Chapter 1 complete" });
  expect(updateProject).toHaveBeenLastCalledWith("chapter-project", { progress: "Older draft" });
  finishEarlier();
  await earlier;
  await next;
  expect(updateProject).toHaveBeenLastCalledWith("chapter-project", { progress: "Chapter 1 complete" });
});
