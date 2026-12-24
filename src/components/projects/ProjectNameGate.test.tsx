import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import ProjectNameGate from "./ProjectNameGate";
import Explainer from "@/pages/Explainer";
import { createProject, updateProject } from "./storyProjects";

vi.mock("@/components/explainer/FormatStudio", () => ({ default: () => <div>Explainer studio</div> }));
vi.mock("@/components/social/titleIdeas", () => ({ listSavedTitles: vi.fn(), saveTitle: vi.fn() }));
vi.mock("./storyProjects", () => ({
  createProject: vi.fn(async () => ({ id: "new-video" })),
  updateProject: vi.fn(async () => undefined),
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("does not continue until the video has a name", async () => {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  render(<MemoryRouter><ProjectNameGate kind="film" onSubmit={onSubmit} /></MemoryRouter>);
  const save = screen.getByRole("button", { name: "Save and continue" });
  expect(save).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Video name"), { target: { value: "   " } });
  expect(save).toBeDisabled();
  fireEvent.submit(save.closest("form")!);
  expect(onSubmit).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Video name"), { target: { value: "  The Cedar   Crossing " } });
  fireEvent.click(save);
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("The Cedar Crossing"));
});

it("asks for a name before the Explainer studio opens, then saves the video and opens it", async () => {
  const Where = () => { const { search } = useLocation(); return <output>{search}</output>; };
  render(<MemoryRouter initialEntries={["/dashboard/explainer?format=whiteboard&stage=generate"]}><Where />
    <Routes><Route path="/dashboard/explainer" element={<Explainer />} /></Routes></MemoryRouter>);
  expect(screen.queryByText("Explainer studio")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Video name"), { target: { value: "How rain forms" } });
  fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
  expect(await screen.findByText("Explainer studio")).toBeInTheDocument();
  expect(createProject).toHaveBeenCalledWith({ title: "How rain forms", category: "explainer" });
  expect(updateProject).toHaveBeenCalledWith("new-video", { project_type: "whiteboard" });
  expect(screen.getByRole("status")).toHaveTextContent("?stage=generate&project=new-video");
});
