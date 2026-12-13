import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectProvider, useProject } from "./ProjectContext";
import { ProjectContext } from "./projectState";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.doUnmock("./projectState");
});

it("reads saved project work inside its provider", () => {
  localStorage.setItem("vidforge_project_state_v1", JSON.stringify({ topic: "Saved project" }));
  function Consumer() {
    return <span>{useProject().topic}</span>;
  }
  render(<ProjectProvider><Consumer /></ProjectProvider>);
  expect(screen.getByText("Saved project")).toBeInTheDocument();
});

it("a refreshed hook reads an existing provider without losing project work", async () => {
  localStorage.setItem("vidforge_project_state_v1", JSON.stringify({ topic: "Keep this project" }));
  // Re-evaluate only the provider/hook module, not its unchanged context dependency.
  vi.resetModules();
  vi.doMock("./projectState", () => ({ ProjectContext }));
  const refreshed = await import("./ProjectContext");
  function RefreshedConsumer() {
    return <span>{refreshed.useProject().topic}</span>;
  }
  render(<ProjectProvider><RefreshedConsumer /></ProjectProvider>);
  expect(screen.getByText("Keep this project")).toBeInTheDocument();
});