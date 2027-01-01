import { platformId, type MonetizationPlatform } from "../../../supabase/functions/_shared/monetizationPlatforms";

const key = (user: string) => `genvast:monetization-platform:${user}`;

export function preferredPlatform(user?: string) {
  try { return user ? platformId(localStorage.getItem(key(user))) : undefined; }
  catch { return undefined; }
}

export function savePreferredPlatform(user: string, platform?: MonetizationPlatform) {
  try {
    if (platform) localStorage.setItem(key(user), platform);
    else localStorage.removeItem(key(user));
  } catch { /* Browser storage is optional. */ }
}

export function createVideoFromTitle(title: string, platform?: MonetizationPlatform) {
  return `/dashboard/create?title=${encodeURIComponent(title)}${platform ? `&platform=${platform}` : ""}`;
}
