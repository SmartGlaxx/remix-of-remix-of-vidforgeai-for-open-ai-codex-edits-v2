type AuthMethodUser = {
  app_metadata?: {
    provider?: string;
    providers?: string[];
  };
  identities?: Array<{ provider: string }> | null;
} | null;

export function hasAuthProvider(user: AuthMethodUser, provider: "email" | "google") {
  if (!user) return false;
  return user.app_metadata?.provider === provider
    || Boolean(user.app_metadata?.providers?.includes(provider))
    || Boolean(user.identities?.some((identity) => identity.provider === provider));
}
