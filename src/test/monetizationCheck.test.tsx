import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import MonetizationCheck from "@/components/social/MonetizationCheck";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
beforeEach(() => invoke.mockReset());

function open() {
  const onPreference = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <MonetizationCheck onPreference={onPreference} />
  </MemoryRouter></QueryClientProvider>);
  return onPreference;
}

it("shows a platform's disqualifiers, ordered steps and latest confirmation date", async () => {
  invoke.mockResolvedValue({ data: {
    confirmedAt: "2027-02-01T08:00:00Z",
    disqualifiers: [{ title: "Reused footage", detail: "Substantive original contribution is required.", source: "https://support.google.com/youtube/answer/1311392" }],
    steps: [{ title: "Check the Earn tab", detail: "Verify your channel’s progress.", source: "https://support.google.com/youtube/answer/72851" }],
  } });
  open();
  expect(await screen.findByRole("heading", { name: "Reused footage" })).toBeInTheDocument();
  expect(screen.getByText("February 1, 2027")).toHaveAttribute("dateTime", "2027-02-01T08:00:00Z");
  const steps = screen.getByRole("region", { name: "Steps to monetize" });
  expect(within(steps).getByRole("list").tagName).toBe("OL");
  expect(within(steps).getByRole("link", { name: "Official source" })).toHaveAttribute("href", "https://support.google.com/youtube/answer/72851");
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(invoke).toHaveBeenCalledExactlyOnceWith("social-intelligence", { body: { action: "monetization_policy", platform: "youtube" } });
});

it("switches guides by platform and falls back to the dated bundled guide if the service is unavailable", async () => {
  invoke.mockResolvedValue({ error: new Error("offline") });
  const onPreference = open();
  fireEvent.change(screen.getByLabelText("Target platform"), { target: { value: "snapchat" } });
  fireEvent.click(screen.getByLabelText("Set this as the default platform for new titles & videos"));
  expect(onPreference).toHaveBeenCalledWith("snapchat");
  expect(await screen.findByText(/The latest confirmation could not be loaded/)).toBeVisible();
  expect(screen.getByRole("heading", { name: /Publish Spotlight videos at least 30 seconds long/ })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: /Reach the long-form ad threshold/ })).not.toBeInTheDocument();
  expect(screen.getByText("January 1, 2027")).toHaveAttribute("dateTime", "2027-01-01");
  expect(invoke).toHaveBeenCalledWith("social-intelligence", { body: { action: "monetization_policy", platform: "snapchat" } });
});
