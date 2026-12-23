import { expect, it } from "vitest";
import { TIER_PERMISSIONS, accountTier, canAccessFeature, canAccessSocialAction, type FeatureKey, type PlanTier } from "@/lib/tierEntitlements";

const capabilities: FeatureKey[] = ["remove_watermark", "custom_logo_watermark", "social_viral_analyzer", "social_competitor_intel", "export_4k", "unlimited_projects"];
const table: [PlanTier, boolean[]][] = [
  ["free", [false, false, false, false, false, false]],
  ["starter", [false, false, true, false, false, false]],
  ["pro", [true, true, true, true, true, true]],
  ["premium", [true, true, true, true, true, true]],
];
it.each(table)("uses the expected permissions for %s", (tier, grants) => {
  expect(capabilities.map(feature => canAccessFeature(tier, feature))).toEqual(grants);
  expect(capabilities.map(feature => TIER_PERMISSIONS[tier][feature])).toEqual(grants);
});

it("derives plans exclusively from trusted app metadata and defaults safely", () => {
  const account = { user_metadata: { plan_tier: "premium" }, app_metadata: { plan_tier: "__proto__" } };
  expect(accountTier(account)).toBe("free");
  expect(accountTier({ app_metadata: { plan_tier: "pro" } })).toBe("pro");
  expect(canAccessFeature(undefined, "export_4k")).toBe(false);
});

it.each(["free", "starter", "pro", "premium"] as PlanTier[])("allows title brainstorming on %s without changing other social permissions", tier => {
  expect(canAccessSocialAction(tier, "brainstorm_titles")).toBe(true);
  expect(canAccessSocialAction(tier, "analyze_title")).toBe(tier !== "free");
  expect(canAccessSocialAction(tier, "competitor_intel")).toBe(tier === "pro" || tier === "premium");
});
