import { createContext } from "react";
import type { Session, User } from "@supabase/supabase-js";
import type { PlanTier } from "@/lib/tierEntitlements";

type AuthState = {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isAdmin: boolean;
  planTier: PlanTier;
  signOut: () => Promise<void>;
};

// Keep context identity outside the refreshed provider/hook module.
export const AuthContext = createContext<AuthState | null>(null);