import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import MonetizationCheck from "@/components/social/MonetizationCheck";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), fetchProject: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock("@/components/projects/storyProjects", () => ({
  listProjects: async () => ({ projects: [{ id: "saved", title: "Saved project" }] }), fetchProject: mocks.fetchProject,
}));
beforeEach(() => vi.clearAllMocks());

function open() {
  const onPreference = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <MonetizationCheck onPreference={onPreference} />
  </MemoryRouter></QueryClientProvider>);
  return onPreference;
}

it("checks locally, loads a saved script and carries a platform into video creation", async () => {
  mocks.fetchProject.mockResolvedValue({ title: "Saved project", state: {form: {seconds: 45, prompt: "Un récit original"}} });
  const onPreference = open();
  await screen.findByRole("option", { name: "Saved project" });
  fireEvent.change(screen.getByLabelText("Load saved project or video"), { target: {value: "project:saved"} });
  await waitFor(() => expect(screen.getByLabelText("Topic / Script / Outline")).toHaveValue("Un récit original"));
  fireEvent.change(screen.getByLabelText("Target platform"), { target: {value: "tiktok"} });
  fireEvent.click(screen.getByLabelText("Use this platform’s rules for new titles & videos"));
  expect(onPreference).toHaveBeenCalledWith("tiktok");
  expect(screen.getByText("Duration · Needs attention")).toBeInTheDocument();
  expect(screen.getByRole("link", {name:"Make a video for this platform"})).toHaveAttribute("href", "/dashboard/create?title=Saved%20project&platform=tiktok");
  expect(mocks.invoke).not.toHaveBeenCalled();
});

it("keeps the local report and video link when optional deeper analysis fails", async () => {
  mocks.invoke.mockResolvedValue({error: new Error("offline")});
  open();
  fireEvent.change(screen.getByLabelText(/^Title$/), {target:{value:"A useful title"}});
  fireEvent.click(screen.getByRole("button", {name:"Run deeper review"}));
  expect(await screen.findByText(/The deeper review is unavailable/)).toBeInTheDocument();
  expect(screen.getByText("Duration · Caution")).toBeInTheDocument();
  expect(screen.getByRole("link", {name:"Make a video for this platform"})).toBeVisible();
  expect(mocks.invoke).toHaveBeenCalledWith("social-intelligence", {body:expect.objectContaining({action:"monetization_check",platform:"youtube"})});
});

it("shows flagged phrases and lets the user apply a revised title", async () => {
  mocks.invoke.mockResolvedValue({data:{status:"caution",checks:[],flags:[{phrase:"Instant profits",explanation:"The result is unsupported.",rewrite:"Present an example"}],titles:["An example of long-term saving"]}});
  open();
  fireEvent.change(screen.getByLabelText(/^Title$/), {target:{value:"Instant profits"}});
  fireEvent.click(screen.getByRole("button", {name:"Run deeper review"}));
  expect(await screen.findByText(/The result is unsupported/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name:"Use this title"}));
  expect(screen.getByLabelText(/^Title$/)).toHaveValue("An example of long-term saving");
  expect(screen.queryByRole("region", {name:"Deeper monetization review"})).toBeNull();
});
