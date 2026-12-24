import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { AuthProvider, useAuth } from "./AuthContext";
import { AuthContext } from "./authState";

const backend = vi.hoisted(() => ({ getSession: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      getSession: backend.getSession,
      signOut: vi.fn(async () => ({})),
    },
    rpc: backend.rpc,
  },
}));

function renderWithQuery(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
}

beforeEach(() => {
  backend.getSession.mockReset().mockResolvedValue({ data: { session: null } });
  backend.rpc.mockReset().mockResolvedValue({ data: false, error: null });
});

afterEach(() => {
  cleanup();
  vi.doUnmock("./authState");
});

it("reads the signed-out session inside the provider", async () => {
  function Consumer() {
    const { user, loading } = useAuth();
    return <span>{loading ? "loading" : user ? "signed in" : "signed out"}</span>;
  }
  renderWithQuery(<AuthProvider><Consumer /></AuthProvider>);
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
  renderWithQuery(<AuthProvider><RefreshedConsumer /></AuthProvider>);
  expect(await screen.findByText("signed out")).toBeInTheDocument();
});

it("gives a server-verified admin Premium access", async () => {
  const user = { id: "admin-user", app_metadata: { plan_tier: "free" } };
  backend.getSession.mockResolvedValue({ data: { session: { user } } });
  backend.rpc.mockResolvedValue({ data: true, error: null });
  function Consumer() {
    const { planTier, isAdmin } = useAuth();
    return <span>{planTier}:{String(isAdmin)}</span>;
  }
  renderWithQuery(<AuthProvider><Consumer /></AuthProvider>);
  expect(await screen.findByText("premium:true")).toBeInTheDocument();
  expect(backend.rpc).toHaveBeenCalledWith("has_role", { _user_id: "admin-user", _role: "admin" });
});
