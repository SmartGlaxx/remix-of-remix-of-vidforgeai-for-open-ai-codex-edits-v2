import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import ProjectsPage from "./ProjectsPage";

const list = vi.hoisted(() => vi.fn());
vi.mock("./storyProjects", async importOriginal => ({
  ...await importOriginal<typeof import("./storyProjects")>(),
  listProjects: list,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("@/contexts/ProjectContext", () => ({ useProject: () => ({}) }));
vi.mock("./DirectorProjects", () => ({
  useDirectorProjects: () => ({}),
  readDeviceFilm: () => ({}),
  hasFilmContent: () => false,
}));
vi.mock("./projectThumbnail", () => ({ useProjectThumbnails: () => ({}) }));
vi.mock("./EarlierVideos", () => ({ default: () => null }));
vi.mock("./NewProjectButton", () => ({ default: () => null }));
vi.mock("@/components/dashboard/ProjectComponentsInspector", () => ({ default: () => null }));

afterEach(() => { cleanup(); list.mockReset(); });

it("filters by concrete video types and opens existing projects through the same route", async () => {
  const projects = [
    { id: "board", title: "My existing whiteboard", category: "explainer", project_type: "whiteboard" },
    { id: "old", title: "My older 3D draft", category: "explainer", project_type: "3d-animation" },
    { id: "clay", title: "My stop-motion video", category: "explainer", project_type: "stop-motion" },
  ].map(project => ({ progress: "Video ready", updated_at: new Date().toISOString(), ...project }));
  list.mockImplementation(async (_limit, { type }) => {
    const matches = type ? projects.filter(project => project.project_type === type) : projects;
    return { projects: matches, total: matches.length };
  });
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/dashboard/projects?kind=explainer"]}><Routes>
    <Route path="/dashboard/projects" element={<ProjectsPage />} />
    <Route path="/dashboard/explainer" element={<h1>Saved project studio</h1>} />
  </Routes></MemoryRouter></QueryClientProvider>);
  const filter = screen.getByRole("combobox", { name: "Filter by video type" });
  expect(filter).toHaveValue("");
  expect(within(filter).queryByRole("option", { name: /explainers?/i })).not.toBeInTheDocument();
  expect(within(filter).getByRole("option", { name: "Stop Motion" })).toBeInTheDocument();
  expect(within(filter).queryByRole("option", { name: "3D Animation" })).not.toBeInTheDocument();
  expect(within(filter).queryByRole("option", { name: "Rotoscoping" })).not.toBeInTheDocument();
  await screen.findByRole("button", { name: "Open My existing whiteboard" });
  expect(screen.getByRole("button", { name: "Open My stop-motion video" })).toBeInTheDocument();
  expect(within(screen.getByRole("button", { name: "Open My older 3D draft" }).closest("article")!)
    .getByText("Character Animation")).toBeInTheDocument();
  fireEvent.change(filter, { target: { value: "whiteboard" } });
  await waitFor(() => expect(list).toHaveBeenLastCalledWith(24, { search: "", category: "explainer", type: "whiteboard" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Open My stop-motion video" })).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Open My existing whiteboard" }));
  expect(await screen.findByRole("heading", { name: "Saved project studio" })).toBeInTheDocument();
});
