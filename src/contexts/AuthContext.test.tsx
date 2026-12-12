import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./AuthContext";
import { AuthContext } from "./authState";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: {
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    getSession: vi.fn(async () => ({ data: { session: null } })),
    signOut: vi.fn(async () => ({})),
  } },
}));

afterEach(() => {
  cleanup();
  vi.doUnmock("./authState");
});

it("reads the signed-out session inside the provider", async () => {
  function Consumer() {
    const { user, loading } = useAuth();
    return <span>{loading ? "loading" : user ? "signed in" : "signed out"}</span>;
  }
  render(<AuthProvider><Consumer /></AuthProvider>);
  expect(await screen.findByText("signed out")).toBeInTheDocument();
});

it("a refreshed hook still reads an already mounted provider", async () => {
  // Refresh replaces AuthContext.tsx, not its unchanged context dependency.
  vi.resetModules();
  vi.doMock("./authState", () => ({ AuthContext }));
  const refreshed = await import("./AuthContext");
  function RefreshedConsumer() {
    const { user, loading } = refreshed.useAuth();
    return <span>{loading ? "loading" : user ? "signed in" : "signed out"}</span>;
  }
  render(<AuthProvider><RefreshedConsumer /></AuthProvider>);
  expect(await screen.findByText("signed out")).toBeInTheDocument();
});