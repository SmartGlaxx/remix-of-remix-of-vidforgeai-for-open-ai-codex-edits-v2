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
  return render(<AuthContext.Provider value={{ user, session: null, loading: false, isAdmin: false, planTier: plan as never, signOut: async () => {} }}>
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

  // Testing an idea opens the lab, which scores the title for its niche without further input.
  backend.invoke.mockResolvedValueOnce({ data: { viral_score: 81, curiosity_gap: { rating: 70, explanation: "Leaves the reason open." }, emotional_valence: 60, mobile_character_safe: true, power_words: ["Disappears"], alternative_titles: [] }, error: null });
  fireEvent.click(within(ideas).getByRole("button", { name: "Test “Why Your First Salary Disappears”" }));
  const lab = await screen.findByRole("dialog");
  expect(within(lab).getByLabelText("Video title")).toHaveValue("Why Your First Salary Disappears");
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", { body: { action: "analyze_title", title: "Why Your First Salary Disappears", topic: "Money for graduates" } }));
  expect(await within(lab).findByLabelText("Title score 81 out of 100")).toBeInTheDocument();
  // Niche comparison is a Pro check, so a Starter account sees why it is unavailable instead of a dead button.
  expect(within(lab).getByText(/Niche and competitor comparison is included from the Pro plan/)).toBeInTheDocument();
  expect(within(lab).getByRole("link", { name: /Make a video with this title/ })).toHaveAttribute("href", "/dashboard/create?title=Why%20Your%20First%20Salary%20Disappears");
  fireEvent.click(within(lab).getByRole("button", { name: "Close" }));

  // Asking again sends the titles already shown so they are not repeated.
  fireEvent.click(screen.getByRole("button", { name: "More ideas" }));
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledTimes(3));
  expect(backend.invoke.mock.calls[2][1].body.avoid).toEqual(["Why Your First Salary Disappears", "5 Money Habits Before 25"]);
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

it("runs both lab checks for a saved title on a Pro account, comparing against its saved niche", async () => {
  backend.rows = [{ id: "9", title: "5 Money Habits Before 25", niche: "Money for graduates", style: null, favorite: false, created_at: "2026-01-01T00:00:00Z" }];
  backend.invoke.mockImplementation(async (_name, { body }) => body.action === "competitor_intel"
    ? { data: { source: "demo", videos: [] }, error: null }
    : { data: { viral_score: 64, curiosity_gap: { rating: 50, explanation: "Clear promise." }, emotional_valence: 40, mobile_character_safe: true, power_words: [], alternative_titles: [] }, error: null });
  show("pro");
  const saved = await screen.findByRole("list", { name: "Saved titles" });
  fireEvent.click(within(saved).getByRole("button", { name: "Test “5 Money Habits Before 25”" }));
  const lab = await screen.findByRole("dialog");
  await waitFor(() => expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", { body: { action: "competitor_intel", keyword: "Money for graduates" } }));
  expect(backend.invoke).toHaveBeenCalledWith("social-intelligence", { body: { action: "analyze_title", title: "5 Money Habits Before 25", topic: "Money for graduates" } });
  expect(await within(lab).findByText("No videos found for this keyword.")).toBeInTheDocument();
});

it("resets the Title Lab save button when a different title is opened", async () => {
  show("free");
  fireEvent.change(screen.getByLabelText("Niche or video idea"), { target: { value: "Money for graduates" } });
  fireEvent.click(screen.getByRole("button", { name: "Brainstorm titles" }));
  const ideas = await screen.findByRole("list", { name: "Title ideas" });

  fireEvent.click(within(ideas).getByRole("button", { name: "Test “Why Your First Salary Disappears”" }));
  const firstLab = await screen.findByRole("dialog");
  fireEvent.click(within(firstLab).getByRole("button", { name: "Save title" }));
  await waitFor(() => expect(backend.insert).toHaveBeenCalledWith({ title: "Why Your First Salary Disappears", niche: "Money for graduates", style: null }));
  expect(within(firstLab).getByRole("button", { name: "Saved" })).toBeDisabled();
  fireEvent.click(within(firstLab).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  fireEvent.click(within(ideas).getByRole("button", { name: "Test “5 Money Habits Before 25”" }));
  const secondLab = await screen.findByRole("dialog");
  const secondSave = within(secondLab).getByRole("button", { name: "Save title" });
  expect(secondSave).toBeEnabled();
  fireEvent.click(secondSave);
  await waitFor(() => expect(backend.insert).toHaveBeenLastCalledWith({ title: "5 Money Habits Before 25", niche: "Money for graduates", style: null }));
});
