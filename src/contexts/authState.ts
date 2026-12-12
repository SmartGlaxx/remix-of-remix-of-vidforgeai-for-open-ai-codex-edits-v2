import { createContext } from "react";
import type { Session, User } from "@supabase/supabase-js";

type AuthState = {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
};

// Keep context identity outside the refreshed provider/hook module.
export const AuthContext = createContext<AuthState | null>(null);