export type PlanTier = "free" | "starter" | "pro" | "premium";
export type FeatureKey =
  | "remove_watermark"
  | "custom_logo_watermark"
  | "social_viral_analyzer"
  | "social_competitor_intel"
  | "export_4k"
  | "unlimited_projects";

export const minimumTier: Record<FeatureKey, PlanTier> = {
  remove_watermark: "pro",
  custom_logo_watermark: "pro",
  social_viral_analyzer: "starter",
  social_competitor_intel: "pro",
  export_4k: "pro",
  unlimited_projects: "pro",
};

export const planRank = { free: 0, starter: 1, pro: 2, premium: 3 };

export function normalizeTier(value: unknown): PlanTier {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(planRank, value) ? value as PlanTier : "free";
}

export function canAccessFeature(tier: PlanTier = "free", feature: FeatureKey): boolean {
  return planRank[normalizeTier(tier)] >= planRank[minimumTier[feature]];
}

export function canAccessSocialAction(tier: PlanTier, action: "brainstorm_titles" | "analyze_title" | "competitor_intel" | "web_research"): boolean {
  if (action === "brainstorm_titles") return true;
  return canAccessFeature(tier, (action === "competitor_intel" || action === "web_research") ? "social_competitor_intel" : "social_viral_analyzer");
}

export const TIER_PERMISSIONS = Object.fromEntries(
  (Object.keys(planRank) as PlanTier[]).map(tier => [tier, Object.fromEntries(
    (Object.keys(minimumTier) as FeatureKey[]).map(feature => [feature, canAccessFeature(tier, feature)]),
  )]),
) as Record<PlanTier, Record<FeatureKey, boolean>>;

export function accountTier(user: { app_metadata?: Record<string, unknown> } | null | undefined): PlanTier {
  return normalizeTier(user?.app_metadata?.plan_tier);
}
