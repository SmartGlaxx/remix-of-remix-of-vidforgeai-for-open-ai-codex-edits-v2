import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import CreatePage from "@/components/dashboard/CreatePage";
import Explainer from "@/pages/Explainer";
import { formats, type ExplainerType } from "@/components/explainer/explainerTypes";
import { directorArtwork, explainerArtwork, typeArtwork } from "./projectArt";

const db = vi.hoisted(() => ({
  createProject: vi.fn(),
  fetchProject: vi.fn(),
  openDirector: vi.fn(),
  studioBusy: false,
  sequenceBusy: false,
}));
vi.mock("@/components/projects/storyProjects", async importOriginal => ({
  ...await importOriginal<typeof import("./storyProjects")>(),
  createProject: db.createProject,
  fetchProject: db.fetchProject,
}));
vi.mock("@/components/projects/DirectorProjects", () => ({ useDirectorProjects: () => ({ open: db.openDirector }) }));
vi.mock("@/contexts/ProjectContext", () => ({ useProject: () => ({ studioBusy: db.studioBusy, sequenceBusy: db.sequenceBusy }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("@/components/dashboard/StoryFramesPage", () => ({ default: () => null }));
vi.mock("@/components/explainer/CharacterFilm", () => ({ default: () => null }));
vi.mock("@/components/explainer/DataLookPicker", () => ({ DataLookPicker: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: vi.fn(() => ({})), functions: { invoke: vi.fn(async () => ({ data: { voices: [] } })) } },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  db.studioBusy = false;
  db.sequenceBusy = false;
});

function Location() {
  const { pathname, search } = useLocation();
  return <output aria-label="Current route">{pathname}{search}</output>;
}

function openCreate(url = "/dashboard/create") {
  db.createProject.mockImplementation(async input => {
    const project = { id: "new-id", updated_at: "", progress: "", state: {}, caption_config: null,
      ...input, project_type: input.project_type ?? null };
    db.fetchProject.mockResolvedValue(project);
    return project;
  });
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[url]}>
    <Location />
    <Routes>
      <Route path="/dashboard/create" element={<CreatePage />} />
      <Route path="/dashboard/script" element={<h2>Director Script</h2>} />
      <Route path="/dashboard/explainer" element={<Explainer />} />
    </Routes>
  </MemoryRouter></QueryClientProvider>);
}

function chooseCard(label: string, title?: string) {
  fireEvent.click(screen.getByRole("button", { name: label }));
  const dialog = within(screen.getByRole("dialog", { name: "New project" }));
  if (title) fireEvent.change(dialog.getByLabelText("Project name"), { target: { value: title } });
  return dialog;
}

it("saves the Whiteboard card format in the initial insert and opens Script directly", async () => {
  openCreate("/dashboard/create?title=How%20rain%20forms");
  const dialog = chooseCard("Create Whiteboard / Hand Reveal");
  expect(dialog.getByLabelText("Project name")).toHaveValue("How rain forms");
  expect(dialog.queryByRole("radio")).not.toBeInTheDocument();
  expect(db.createProject).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "Create project" }));

  expect(await screen.findByRole("heading", { level: 2, name: "Script" })).toBeInTheDocument();
  expect(db.createProject).toHaveBeenCalledExactlyOnceWith({ title: "How rain forms", category: "explainer", project_type: "whiteboard" });
  expect(screen.getByLabelText("Current route")).toHaveTextContent("/dashboard/explainer?project=new-id");
  expect(screen.queryByRole("heading", { name: "Choose the explainer type" })).not.toBeInTheDocument();
});

it("creates a named Short Film in Director without asking for a format", async () => {
  openCreate();
  const dialog = chooseCard("Create Short Film", "Cedar Crossing");
  expect(dialog.queryByRole("radio")).not.toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Create project" }));

  expect(await screen.findByRole("heading", { name: "Director Script" })).toBeInTheDocument();
  expect(db.createProject).toHaveBeenCalledExactlyOnceWith({ title: "Cedar Crossing", category: "director" });
  expect(db.openDirector).toHaveBeenCalledWith(expect.objectContaining({ id: "new-id", category: "director" }));
});

it.each(["Create Explainer", "New Video"])("requires a format before creating from %s", async button => {
  openCreate();
  const dialog = chooseCard(button, "Saving for college");
  if (button === "New Video") {
    expect(screen.getByRole("dialog", { name: "New project" })).toHaveClass("sm:max-w-4xl");
    const director = dialog.getByRole("button", { name: "Director", description: /storyboard and direct/i });
    const explainer = dialog.getByRole("button", { name: "Explainer" });
    expect(director).toBeEnabled();
    expect(director.querySelector("img")).toHaveAttribute("src", directorArtwork);
    expect(explainer.querySelector("img")).toHaveAttribute("src", explainerArtwork);
    expect(explainer).toHaveAccessibleDescription();
    fireEvent.click(explainer);
  }
  const submit = dialog.getByRole("button", { name: "Create project" });
  expect(submit).toBeDisabled();
  fireEvent.submit(submit.closest("form")!);
  expect(db.createProject).not.toHaveBeenCalled();
  for (const id of Object.keys(formats) as ExplainerType[]) {
    const [, name, description] = formats[id];
    const radio = dialog.getByRole("radio", { name, description });
    const poster = radio.closest("label")?.querySelector("img");
    expect(typeArtwork[id]).toBeTruthy();
    expect(poster).toHaveAttribute("src", typeArtwork[id]);
    expect(poster).toHaveAttribute("alt", "");
  }
  const data = dialog.getByRole("radio", { name: "Data Animation" });
  fireEvent.click(data);
  expect(data).toBeChecked();
  fireEvent.click(submit);
  expect(await screen.findByRole("heading", { level: 2, name: "Script" })).toBeInTheDocument();
  expect(db.createProject).toHaveBeenCalledExactlyOnceWith({ title: "Saving for college", category: "explainer", project_type: "data" });
});

it("keeps Director creation blocked during an active render", () => {
  db.sequenceBusy = true;
  openCreate();
  const dialog = chooseCard("Create Short Film", "In progress");
  const submit = dialog.getByRole("button", { name: "Create project" });
  expect(submit).toBeDisabled();
  expect(dialog.getByRole("status")).toHaveTextContent("Wait for the current render to finish");
  fireEvent.submit(submit.closest("form")!);
  expect(db.createProject).not.toHaveBeenCalled();
});
