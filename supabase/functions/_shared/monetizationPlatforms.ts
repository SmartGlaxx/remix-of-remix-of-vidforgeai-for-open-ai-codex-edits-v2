export const platformIds = ["youtube", "youtube_shorts", "tiktok", "instagram", "facebook", "x", "snapchat", "linkedin", "twitch", "pinterest"] as const;
export type MonetizationPlatform = typeof platformIds[number];
export const aspectRatios = ["16:9", "9:16", "1:1", "4:5", "2:3"] as const;
export type MonetizationAspect = typeof aspectRatios[number];
type PlatformRules = {
  name: string; duration: string; min?: number; max?: number;
  aspects: readonly MonetizationAspect[]; aspectRequired?: boolean;
  originality: string; safety: string; packaging: string; music: string; sources: readonly string[];
};

const credible = "Support factual claims with credible sources. Avoid graphic violence, slurs and sensational framing. Use appropriate context and disclosures for medical or financial topics; a disclaimer does not make an unsupported claim acceptable.";
const honest = "Make the title, thumbnail and opening accurately reflect what the video delivers. Avoid fake urgency, invented results and misleading before-and-after imagery.";
const rights = "Verify rights to music and footage for this platform, commercial use and the specific placement. A license for another platform may not transfer.";
const synthetic = "Disclose realistic synthetic or altered material where the platform requires a label. Document creator contribution and rights to any reused material.";

export const platformRulesReviewed = "2027-01-01";
export const platformRules: Record<MonetizationPlatform, PlatformRules> = {
  youtube: {
    name: "YouTube · Long-form", duration: "Use the length the story needs. Eight minutes is a mid-roll threshold, not a requirement to monetize a long-form video.",
    aspects: ["16:9"], originality: "Add substantial original commentary or creative work. Mass-produced or lightly repackaged uploads can be ineligible. " + synthetic,
    safety: credible, packaging: honest, music: rights,
    sources: ["https://support.google.com/youtube/answer/1311392", "https://support.google.com/youtube/answer/6162278", "https://support.google.com/youtube/answer/14328491", "https://support.google.com/youtube/answer/6175006"],
  },
  youtube_shorts: {
    name: "YouTube · Shorts", duration: "Square or vertical Shorts can run up to three minutes.", max: 180,
    aspects: ["9:16", "1:1", "4:5", "2:3"], aspectRequired: true, originality: "Non-original views may be ineligible. Add meaningful creative contribution. " + synthetic,
    safety: credible, packaging: honest + " Deliver the payoff quickly.", music: "A Short over one minute with an active Content ID claim can be blocked. Use cleared audio and check track limits.",
    sources: ["https://support.google.com/youtube/answer/15424877", "https://support.google.com/youtube/answer/12504220", "https://support.google.com/youtube/answer/14328491"],
  },
  tiktok: {
    name: "TikTok · Creator Rewards", duration: "Plan at least one minute for Creator Rewards. Confirm account and region eligibility in TikTok.", min: 60,
    aspects: ["9:16"], originality: "Create original work for the program. Reposts and lightly modified footage can be ineligible. Label realistic AI-generated material as TikTok requires.",
    safety: credible, packaging: honest, music: rights + " Check Program restrictions on copyrighted music and separate sponsorships from your rewards strategy.",
    sources: ["https://support.tiktok.com/en/business-and-creator/creator-rewards-program/creator-rewards-program", "https://support.tiktok.com/en/using-tiktok/creating-videos/ai-generated-content"],
  },
  instagram: {
    name: "Instagram · Reels, Gifts & Branded Content", duration: "Start with 15–90 seconds for a concise Reel. Gifts and paid partnerships have separate eligibility and terms.",
    aspects: ["9:16"], originality: "Make an original creative contribution. Use any applicable AI label and Meta's paid partnership label for branded content.",
    safety: credible + " Check partnership restrictions before featuring regulated products.", packaging: honest, music: rights + " Verify that the selected track is usable in branded content.",
    sources: ["https://help.instagram.com/512371932629820", "https://help.instagram.com/616901995832907/", "https://business-auth.facebook.com/business/learn/lessons/how-make-money-facebook"],
  },
  facebook: {
    name: "Facebook · Reels & longer videos", duration: "Try 30–90 seconds for a short Reel, or use a longer cut when the story needs it. Check Content Monetization in your dashboard for eligible Reels and longer videos.",
    aspects: ["9:16", "16:9"], originality: "Prioritize video you make or significantly transform. Disclose partnerships and use Meta's applicable synthetic-content labels.",
    safety: credible, packaging: honest, music: rights,
    sources: ["https://about.fb.com/news/2025/06/making-it-easier-to-create-videos-on-facebook/", "https://business-auth.facebook.com/business/learn/lessons/understand-monetization-eligibility-status"],
  },
  x: {
    name: "X · Creator Revenue Sharing", duration: "Try 15–90 seconds for a focused clip. Check your upload limits and program eligibility.",
    aspects: ["16:9", "9:16", "1:1"], originality: "Use original or licensed material. Give clear context for manipulated media and check the monetization standards.",
    safety: credible, packaging: honest + " Avoid engagement manipulation.", music: rights,
    sources: ["https://help.x.com/en/using-x/creator-revenue-sharing", "https://help.x.com/en/rules-and-policies/content-monetization-standards"],
  },
  snapchat: {
    name: "Snapchat · Spotlight", duration: "Eligible Spotlight videos must be at least 30 seconds under the current Monetization Program.", min: 30,
    aspects: ["9:16"], originality: "Publish original material suitable for recommendation. Confirm the current disclosure and creator terms for synthetic media.",
    safety: credible, packaging: honest + " Use a clear visual opening and readable captions.", music: rights,
    sources: ["https://help.snapchat.com/hc/en-us/articles/14669003687444-About-Snapchat-s-Monetization-Program"],
  },
  linkedin: {
    name: "LinkedIn · Creator video & BrandLink", duration: "Try 30–120 seconds for a focused professional clip. BrandLink is a program for selected inventory. Confirm access separately.",
    aspects: ["16:9", "9:16", "1:1", "4:5"], originality: "Show original expertise, cite sources and clearly disclose synthetic or manipulated depictions of real events.",
    safety: credible + " Keep the tone professional and substantiate career and business claims.", packaging: honest, music: rights,
    sources: ["https://business.linkedin.com/advertise/ads/sponsored-content/brandlink", "https://www.linkedin.com/help/linkedin/answer/a1340752"],
  },
  twitch: {
    name: "Twitch · Affiliate, Partner & VOD", duration: "VOD length follows the stream. Try a 30–120 second cut for a standalone highlight. Affiliate and Partner eligibility involve channel activity and program terms.",
    aspects: ["16:9"], originality: "Use your own stream or licensed footage. Disclose sponsorships and label content appropriately.",
    safety: credible + " Apply Twitch content classification labels when required.", packaging: honest + " Set the stream title and category accurately.", music: rights + " Check coverage separately for live, VOD and clips.",
    sources: ["https://help.twitch.tv/articles/en_US/Knowledge/partner-program-overview", "https://help.twitch.tv/s/article/video-on-demand", "https://help.twitch.tv/s/article/music-options-for-streamers"],
  },
  pinterest: {
    name: "Pinterest · Creator, Affiliate & Paid Partnerships", duration: "Try 15–60 seconds for a concise Video Pin and check the current Pin specs for the chosen placement.",
    aspects: ["2:3", "9:16", "1:1"], originality: "Publish your own useful material. Disclose paid partnerships or affiliate relationships and follow applicable commercial-content rules.",
    safety: credible + " Avoid spammy and misleading affiliate claims.", packaging: honest + " Match the Pin to the destination page and label partnerships.", music: rights,
    sources: ["https://help.pinterest.com/en/article/review-pin-specs", "https://help.pinterest.com/en/business/article/paid-partnerships-for-creators", "https://policy.pinterest.com/en/commercial-and-branded-content-guidelines"],
  },
};

export function platformId(value: unknown): MonetizationPlatform | undefined {
  return platformIds.find(id => id === value);
}

export function monetizationGuidance(value: unknown) {
  const id = platformId(value);
  if (!id) return undefined;
  const rule = platformRules[id];
  return { platform: rule.name, duration: rule.duration, suggestedAspectRatios: rule.aspects,
    originality: rule.originality, brandSafety: rule.safety, titleThumbnailHook: rule.packaging, musicRights: rule.music };
}

export type PolicyCheck = { criterion: string; status: "pass" | "caution" | "at_risk"; reason: string; fix?: string };
export type PolicyInput = { title: string; script: string; duration?: number; aspect?: MonetizationAspect; synthetic?: boolean };

export function localMonetizationCheck(id: MonetizationPlatform, input: PolicyInput): PolicyCheck[] {
  const rule = platformRules[id];
  const duration = input.duration;
  const hasDuration = typeof duration === "number" && Number.isFinite(duration) && duration > 0;
  const durationRisk = hasDuration && ((rule.min !== undefined && duration < rule.min) || (rule.max !== undefined && duration > rule.max));
  const suppliedAspect = input.aspect && aspectRatios.includes(input.aspect);
  const formatFits = suppliedAspect && rule.aspects.includes(input.aspect!);
  const title = input.title.trim();
  const assumedDisclosure = /(?:ai.generated|synthetic|digitally altered|生成ai|ai生成|généré\p{L}* par (?:l['’])?ia|generad[oa] por ia|بالذكاء الاصطناعي)/iu.test(input.script);
  return [
    { criterion: "Duration", status: durationRisk ? "at_risk" : hasDuration && (rule.min || rule.max) ? "pass" : "caution",
      reason: rule.duration, fix: !hasDuration ? "Enter your planned duration in seconds." : durationRisk ? "Adjust the duration or target a different placement." : undefined },
    { criterion: "Aspect ratio", status: formatFits ? "pass" : suppliedAspect && rule.aspectRequired ? "at_risk" : "caution",
      reason: `${rule.aspectRequired ? "Use" : "Suggested for this placement"} ${rule.aspects.join(", ")}.`, fix: formatFits ? undefined : "Choose an aspect ratio for this placement." },
    { criterion: "Originality and AI disclosure", status: "caution", reason: rule.originality,
      fix: input.synthetic || assumedDisclosure ? "Check whether to enable the platform’s disclosure label before uploading." : "Verify the source of all assets and whether disclosure is required." },
    { criterion: "Brand safety", status: "caution", reason: rule.safety, fix: "Review visuals and factual claims in context." },
    { criterion: "Title, thumbnail and hook", status: title ? "caution" : "at_risk", reason: title ? rule.packaging : "A title is needed to review the opening promise.", fix: title ? "Compare the actual first frames and payoff with the title." : "Add a working title." },
    { criterion: "Music and footage rights", status: "caution", reason: rule.music, fix: "Verify the license for every third-party asset before upload." },
  ];
}

export function monetizationPrompt(value: unknown) {
  const guidance = monetizationGuidance(value);
  return guidance ? "\nOptional publishing guidance. Follow this target when choosing framing, examples, hooks, duration targets, disclosures and visuals. Keep the user's language, locked narration, facts and explicit format or runtime constraints. Do not claim approval or invent licenses, account details or disclosures. " + JSON.stringify(guidance) : "";
}
