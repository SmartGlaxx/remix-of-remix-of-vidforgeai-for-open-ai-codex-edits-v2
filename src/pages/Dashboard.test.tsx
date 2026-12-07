import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import Dashboard from "./Dashboard";

const authUser = vi.hoisted(() => ({ email: "director@example.com", app_metadata: { provider: "email", providers: ["email"] } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: authUser, signOut: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  functions: { invoke: vi.fn() },
  auth: {
    getUser: vi.fn().mockResolvedValue({ data: { user: authUser }, error: null }),
    updateUser: vi.fn(),
  },
} }));
beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollTo = vi.fn();
});
afterEach(cleanup);

it("retains the Director draft through navigation and a fresh page load", async () => {
  const first = render(<MemoryRouter initialEntries={["/dashboard/director"]}><Dashboard /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText("Shot description"), { target: { value: "Astronaut crossing Mars" } });
  fireEvent.change(screen.getByLabelText("Start frame (required)"), { target: { value: "https://example.com/start.png" } });
  fireEvent.change(screen.getByLabelText("End frame (required)"), { target: { value: "https://example.com/end.png" } });
  fireEvent.change(screen.getByLabelText("Dialogue"), { target: { value: "We made it." } });
  fireEvent.change(screen.getByText("Duration").closest("label")?.querySelector("select") as HTMLSelectElement, { target: { value: "15" } });
  fireEvent.click(screen.getAllByRole("link", { name: "Final cut" })[0]);
  fireEvent.change(await screen.findByLabelText("GPU pool rate"), { target: { value: "3.75" } });
  fireEvent.click(screen.getAllByRole("link", { name: "Director" })[0]);
  expect(screen.getByLabelText("Shot description")).toHaveValue("Astronaut crossing Mars");
  await waitFor(() => expect(JSON.parse(localStorage.getItem("vidforge_project_state_v1") || "{}").poolRate).toBe(3.75));
  first.unmount();
  render(<MemoryRouter initialEntries={["/dashboard/director"]}><Dashboard /></MemoryRouter>);
  expect(await screen.findByLabelText("Shot description")).toHaveValue("Astronaut crossing Mars");
  expect(screen.getByLabelText("Start frame (required)")).toHaveValue("https://example.com/start.png");
  expect(screen.getByLabelText("End frame (required)")).toHaveValue("https://example.com/end.png");
  expect(screen.getByLabelText("Dialogue")).toHaveValue("We made it.");
});

it("opens Script without the retired Title step and persists script edits", async () => {
  localStorage.setItem("vidforge_project_state_v1", JSON.stringify({ scriptSections: [{ section: "Opening", text: "Old scene" }] }));
  const first = render(<MemoryRouter initialEntries={["/dashboard/script"]}><Dashboard /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText("Title / topic"), { target: { value: "A journey home" } });
  fireEvent.change(screen.getByLabelText("Script section 1"), { target: { value: "The traveler arrives at dawn." } });
  first.unmount();
  render(<MemoryRouter initialEntries={["/dashboard/script"]}><Dashboard /></MemoryRouter>);
  expect(await screen.findByLabelText("Title / topic")).toHaveValue("A journey home");
  expect(screen.getByLabelText("Script section 1")).toHaveValue("The traveler arrives at dawn.");
});

it.each([
  ["projects", "Projects"], ["script", "Script"], ["story-canvas", "Story Canvas"],
  ["storyboard", "Storyboard"], ["shot-lab", "Shot Lab"], ["final-cut", "Final cut"],
  ["export", "Export"], ["assets", "Assets"], ["production", "Production"], ["settings", "Settings"],
])("renders the %s page without duplicate top navigation", async (path, title) => {
  render(<MemoryRouter initialEntries={[`/dashboard/${path}`]}><Dashboard /></MemoryRouter>);
  expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Production steps" })).not.toBeInTheDocument();
  expect(screen.getByRole("navigation", { name: "Director sidebar" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Sequence" })).not.toBeInTheDocument();
});

it("applies the selected accent across pages and retains it on reload", async () => {
  const first = render(<MemoryRouter initialEntries={["/dashboard/settings"]}><Dashboard /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Cyan Ocean blue" }));
  expect(document.querySelector(".director-shell")).toHaveAttribute("data-accent", "cyan");
  fireEvent.click(screen.getAllByRole("link", { name: "Projects" })[0]);
  expect(await screen.findByRole("heading", { name: "Projects" })).toBeInTheDocument();
  expect(document.querySelector(".director-shell")).toHaveAttribute("data-accent", "cyan");
  first.unmount();
  render(<MemoryRouter initialEntries={["/dashboard/director"]}><Dashboard /></MemoryRouter>);
  expect(document.querySelector(".director-shell")).toHaveAttribute("data-accent", "cyan");
});
