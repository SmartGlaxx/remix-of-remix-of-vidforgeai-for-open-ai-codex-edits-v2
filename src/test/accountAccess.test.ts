import { expect, it, vi } from "vitest";
import { resolveAccountTier } from "../../supabase/functions/_shared/accountAccess";

it("gives a server-verified admin the highest plan", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const tier = await resolveAccountTier({ rpc }, { id: "admin-user", app_metadata: { plan_tier: "free" } });
  expect(tier).toBe("premium");
  expect(rpc).toHaveBeenCalledWith("has_role", { _user_id: "admin-user", _role: "admin" });
});

it("preserves a non-admin's saved plan", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
  await expect(resolveAccountTier({ rpc }, { id: "pro-user", app_metadata: { plan_tier: "pro" } })).resolves.toBe("pro");
});

it("fails closed when the role cannot be verified", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "unavailable" } });
  await expect(resolveAccountTier({ rpc }, { id: "unknown-user" })).rejects.toThrow("Could not verify account permissions.");
});
