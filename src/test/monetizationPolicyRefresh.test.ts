import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fetchOfficialDocument, refreshMonetizationGuide } from "../../supabase/functions/refresh-monetization-policy/refresh";
import { initialMonetizationGuide, monetizationPolicySources } from "../../supabase/functions/_shared/monetizationGuide";
import { platformIds } from "../../supabase/functions/_shared/monetizationPlatforms";

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("AbortSignal", { timeout: () => new AbortController().signal });
});
afterEach(() => vi.unstubAllGlobals());

const evidence = "The current program requires a creator to confirm account eligibility.";
const docs = (suffix = "") => vi.fn(async (url: string) => ({ url, text: evidence + suffix }));
const card = (title: string) => ({ title, detail: "Review the current program before applying to enroll.", evidence, sourceIndex: 0 });
const draft = { disqualifiers: [card("Reused content"), card("Unsafe promotion")], steps: [card("Confirm eligibility"), card("Apply")] };

it("provides cards and official sources for every platform placement", () => {
  for (const platform of platformIds) {
    const guide = initialMonetizationGuide(platform);
    expect(guide.disqualifiers.length).toBeGreaterThanOrEqual(4);
    expect(guide.steps.length).toBeGreaterThanOrEqual(3);
    for (const card of [...guide.steps, ...guide.disqualifiers]) {
      expect(monetizationPolicySources(platform)).toContain(card.source);
    }
  }
});

it("reconfirms unchanged documents and atomically replaces cards when official text changes", async () => {
  const summarize = vi.fn().mockResolvedValueOnce(draft).mockResolvedValueOnce({
    ...draft, steps: [card("Check the new threshold"), card("Finish onboarding")],
  });
  const first = await refreshMonetizationGuide("youtube", null, { fetchDocument: docs(), summarize, now: () => new Date("2027-01-01") });
  expect(first.steps[0]).not.toHaveProperty("evidence");
  const same = await refreshMonetizationGuide("youtube", first, { fetchDocument: docs(), summarize, now: () => new Date("2027-02-01") });
  expect(summarize).toHaveBeenCalledTimes(1);
  expect(same).toEqual({ ...first, confirmed_at: "2027-02-01T00:00:00.000Z" });
  const changed = await refreshMonetizationGuide("youtube", same, { fetchDocument: docs(" Revised payout information."), summarize });
  expect(summarize).toHaveBeenCalledTimes(2);
  expect(changed.steps.map(step => step.title)).toEqual(["Check the new threshold", "Finish onboarding"]);
  expect(changed.source_hash).not.toBe(first.source_hash);
});

it("leaves the previous snapshot usable if a source or evidence fails", async () => {
  const summarize = vi.fn().mockResolvedValue(draft);
  const previous = await refreshMonetizationGuide("snapchat", null, { fetchDocument: docs(), summarize });
  await expect(refreshMonetizationGuide("snapchat", previous, {
    fetchDocument: vi.fn().mockRejectedValue(new Error("Source unavailable")), summarize,
  })).rejects.toThrow("Source unavailable");
  expect(summarize).toHaveBeenCalledTimes(1);
  summarize.mockResolvedValue({ ...draft, steps: [{...card("Unverified threshold"), evidence: "Invented program evidence not present on the source."}, card("Apply")] });
  await expect(refreshMonetizationGuide("snapchat", previous, { fetchDocument: docs(" Changed."), summarize })).rejects.toThrow("not traceable");
  expect(previous.steps[0].title).toBe("Confirm eligibility");
});

it("checks readable official HTML and refuses a cross-origin redirect", async () => {
  const url = "https://example.test/policy";
  const html = new Response(`<title>Policy</title><main><script>noise</script><p>${"Official policy &amp; terms. ".repeat(40)}</p></main>`,
    { headers: { "content-type": "text/html" } });
  const document = await fetchOfficialDocument(url, vi.fn().mockResolvedValue(html));
  expect(document.text).toContain("Official policy & terms.");
  expect(document.text).not.toContain("noise");
  const redirected = vi.fn().mockResolvedValue(Response.redirect("https://elsewhere.test/"));
  await expect(fetchOfficialDocument(url, redirected)).rejects.toThrow("outside its official origin");
  expect(redirected).toHaveBeenCalledTimes(1);
});
