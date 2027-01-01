import { expect, it } from "vitest";
import { localMonetizationCheck, monetizationGuidance, monetizationPrompt, platformIds, platformRules } from "../../supabase/functions/_shared/monetizationPlatforms";

it("defines official sources and guidance for all placements without assuming eligibility", () => {
  expect(platformIds).toHaveLength(10);
  for (const id of platformIds) {
    expect(platformRules[id].sources.every(source => source.startsWith("https://"))).toBe(true);
    expect(Object.values(monetizationGuidance(id)!).every(Boolean)).toBe(true);
  }
  expect(monetizationPrompt("unknown")).toBe("");
  expect(monetizationPrompt("youtube_shorts")).toContain("three minutes");
});

it("reports pass, caution and risk using program-specific rules", () => {
  const source = { title: "Les arbres et la ville", script: "Une illustration générée par IA.", duration: 90, aspect: "9:16" as const };
  const shorts = localMonetizationCheck("youtube_shorts", source);
  expect(shorts.slice(0, 2).map(check => check.status)).toEqual(["pass", "pass"]);
  expect(shorts[2]).toMatchObject({ status: "caution", fix: expect.stringContaining("disclosure label") });
  expect(localMonetizationCheck("youtube_shorts", {...source, duration: 181, aspect: "16:9"}).slice(0, 2).map(check => check.status)).toEqual(["at_risk", "at_risk"]);
  expect(localMonetizationCheck("tiktok", {...source, duration: 59})[0].status).toBe("at_risk");
  expect(localMonetizationCheck("snapchat", {...source, duration: 30})[0].status).toBe("pass");
  expect(localMonetizationCheck("linkedin", source)[0].status).toBe("caution");
  expect(localMonetizationCheck("twitch", {...source, duration: NaN})[0].fix).toContain("Enter");
});
