import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import AccountSecuritySettings from "./AccountSecuritySettings";
import { hasAuthProvider } from "@/lib/authMethods";

const getUser = vi.fn();
const updateUser = vi.fn();
let currentUser: User;

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: (...args: unknown[]) => getUser(...args), updateUser: (...args: unknown[]) => updateUser(...args) } },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: currentUser }) }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));

function account(providers: string[]) {
  return {
    id: "account-1",
    email: "smartegbuchulem@gmail.com",
    app_metadata: { provider: providers[0], providers },
    identities: providers.map((provider) => ({ provider })),
  } as User;
}

beforeEach(() => {
  vi.clearAllMocks();
  currentUser = account(["google"]);
  getUser.mockResolvedValue({ data: { user: currentUser }, error: null });
  updateUser.mockResolvedValue({ data: { user: account(["google", "email"]) }, error: null });
});

afterEach(cleanup);

it("adds a password to a Google account without asking for a current password", async () => {
  render(<AccountSecuritySettings />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Add password" })).toBeEnabled());
  expect(screen.getByLabelText("Account email")).toHaveValue("smartegbuchulem@gmail.com");
  expect(screen.getByLabelText("Account email")).toHaveAttribute("readonly");
  expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Create a password"), { target: { value: "a-secure-password" } });
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "a-secure-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Add password" }));

  await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ password: "a-secure-password" }));
  expect(await screen.findByText("Email and password enabled")).toBeInTheDocument();
  expect(screen.getByText("Google connected")).toBeInTheDocument();
});

it("requires the current password when changing an existing email/password credential", async () => {
  currentUser = account(["google", "email"]);
  getUser.mockResolvedValue({ data: { user: currentUser }, error: null });
  render(<AccountSecuritySettings />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Change password" })).toBeEnabled());

  fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "old-password" } });
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new-secure-password" } });
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "new-secure-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));

  await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ password: "new-secure-password", current_password: "old-password" }));
});

it("does not submit mismatched passwords", async () => {
  render(<AccountSecuritySettings />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Add password" })).toBeEnabled());
  fireEvent.change(screen.getByLabelText("Create a password"), { target: { value: "a-secure-password" } });
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "different-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Add password" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("The new passwords do not match.");
  expect(updateUser).not.toHaveBeenCalled();
});

it("recognizes providers from both fresh identities and session metadata", () => {
  expect(hasAuthProvider({ app_metadata: { providers: ["google"] } }, "email")).toBe(false);
  expect(hasAuthProvider({ identities: [{ provider: "email" }] }, "email")).toBe(true);
  expect(hasAuthProvider({ app_metadata: { provider: "google" } }, "google")).toBe(true);
});
