import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthContext } from "@/contexts/authState";

const backend = vi.hoisted(() => ({ invoke: vi.fn(), insert: vi.fn(), rows: [] as Record<string, unknown>[] }));
vi.mock("@/integrations/supabase/client", () => {
  const list = () => {
    const query: Record<string, unknown> = {};
    for (const method of ["select", "ilike", "order"]) query[method] = () => query;
    query.range = async () => ({ data: backend.rows, error: null, count: backend.rows.length });
    return query;
  };
  return { supabase: { functions: { invoke: backend.invoke }, from: () => ({ ...list(), insert: backend.insert }) } };
});
import SocialReadinessPage from "@/components/social/SocialReadinessPage";

function show(plan: string) {
  const user = { app_metadata: { plan_tier: plan } } as never;
  return render(<AuthContext.Provider value={{ user, session: null, loading: false, signOut: async () => {} }}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><SocialReadinessPage /></MemoryRouter>
    </QueryClientProvider>
  </AuthContext.Provider>);
}

beforeEach(() => {
  backend.rows = [];
  backend.invoke.mockReset().mockResolvedValue({ data: { ideas: [
    { title: "Why Your First Salary Disappears", style: "Curiosity", angle: "Names a familiar pain.", mobile_character_safe: true },
    { title: "5 Money Habits Before 25", style: "Numbered", angle: "", mobile_character_safe: true },
  ] }, error: null });
  backend.insert.mockReset().mockImplementation(async row => { backend.rows = [{ id: "1", favorite: false, created_at: "2026-01-01T00:00:00Z", ...row }]; return { error: null }; });
});

it("brainstorms titles for a niche, stores a chosen one and hands it to the tester", async () => {
  show("starter");
  fireEvent.change(screen.getByLabelText("Niche or video idea"), { target: { value: "Money for graduates" } });
  fireEvent.click(screen.getByRole("button", { name: "Brainstorm titles" }));
  const ideas = await screen.findByRole("list", { name: "Title ideas" });
  expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", { body: { action: "brainstorm_titles", niche: "Money for graduates", audience: "", count: 10, avoid: [] } });
  expect(within(ideas).getAllByRole("listitem")).toHaveLength(2);

  fireEvent.click(within(ideas).getByRole("button", { name: "Save “5 Money Habits Before 25”" }));
  await waitFor(() => expect(backend.insert).toHaveBeenCalledWith({ title: "5 Money Habits Before 25", niche: "Money for graduates", style: "Numbered" }));
  expect(await within(await screen.findByRole("list", { name: "Saved titles" })).findByText("5 Money Habits Before 25")).toBeInTheDocument();
  expect(within(ideas).getByRole("button", { name: "Saved “5 Money Habits Before 25”" })).toBeDisabled();

  fireEvent.click(within(ideas).getByRole("button", { name: "Test “Why Your First Salary Disappears”" }));
  expect(screen.getByLabelText("Video title")).toHaveValue("Why Your First Salary Disappears");

  // Asking again sends the titles already shown so they are not repeated.
  fireEvent.click(screen.getByRole("button", { name: "More ideas" }));
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledTimes(2));
  expect(backend.invoke.mock.calls[1][1].body.avoid).toEqual(["Why Your First Salary Disappears", "5 Money Habits Before 25"]);
});

it("allows free accounts to generate and save titles while title analysis remains gated", async () => {
  show("free");
  fireEvent.change(screen.getByLabelText("Niche or video idea"), { target: { value: "Money for graduates" } });
  fireEvent.click(screen.getByRole("button", { name: "Brainstorm titles" }));
  expect(await screen.findByRole("list", { name: "Title ideas" })).toBeInTheDocument();
  expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", { body: { action: "brainstorm_titles", niche: "Money for graduates", audience: "", count: 10, avoid: [] } });
  expect(screen.queryByLabelText("Video title")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Add your own title"), { target: { value: "  My own   idea " } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(backend.insert).toHaveBeenCalledWith({ title: "My own idea", niche: "", style: null }));
  expect(backend.invoke).toHaveBeenCalledTimes(1);
});
