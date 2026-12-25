import { accountTier, type PlanTier } from "./tierEntitlements.ts";

export type RoleClient = {
  rpc: (name: "has_role", args: { _user_id: string; _role: "admin" }) => PromiseLike<{
    data: boolean | null;
    error: { message: string } | null;
  }>;
};

export type AccountWithMetadata = {
  id: string;
  app_metadata?: Record<string, unknown>;
};

/** Resolve paid access from a server-verified role, never browser storage. */
export async function resolveAccountTier(client: RoleClient, user: AccountWithMetadata): Promise<PlanTier> {
  const { data, error } = await client.rpc("has_role", { _user_id: user.id, _role: "admin" });
  if (error) throw new Error("Could not verify account permissions.");
  return data === true ? "premium" : accountTier(user);
}
