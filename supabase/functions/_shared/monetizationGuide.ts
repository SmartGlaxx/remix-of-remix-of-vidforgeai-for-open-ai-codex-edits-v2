import { platformRules, platformRulesReviewed, type MonetizationPlatform } from "./monetizationPlatforms.ts";

export type PolicyCard = { title: string; detail: string; source: string };
export type MonetizationGuide = { confirmedAt: string; disqualifiers: PolicyCard[]; steps: PolicyCard[] };
type Step = readonly [title: string, detail: string];

const youtubeEligibility = "https://support.google.com/youtube/answer/72851";
const affiliate = "https://help.twitch.tv/s/article/joining-the-affiliate-program";
const startupSteps: Record<MonetizationPlatform, readonly Step[]> = {
  youtube: [
    ["Check your channel eligibility", "Open YouTube Studio → Earn. Check country availability, channel standing, two-step verification and access to advanced features."],
    ["Reach the long-form ad threshold", "For ad revenue, reach 1,000 subscribers and 4,000 valid public watch hours in the last 12 months on this path. Shorts Feed watch time does not count toward those hours."],
    ["Apply and finish payouts setup", "Accept the Partner Program terms, link an active AdSense for YouTube account, and wait for channel review. After approval, accept the relevant monetization module."],
  ],
  youtube_shorts: [
    ["Check eligibility in YouTube Studio", "Open Earn to check your country, account standing and progress. Use square or vertical Shorts up to three minutes."],
    ["Reach the Shorts ad threshold", "For the Shorts ad path, reach 1,000 subscribers and 10 million valid public Shorts views in 90 days. Check Earn for the current qualified-view definition and your progress."],
    ["Apply and accept the Shorts module", "Apply to the Partner Program, link AdSense for YouTube and accept the Shorts Monetization Module before counting eligible Shorts views toward revenue."],
  ],
  tiktok: [
    ["Confirm account eligibility", "Check Creator Rewards in TikTok Studio for region, age, account type, account standing and the current follower and view thresholds."],
    ["Apply in TikTok Studio", "Open Creator Rewards and follow the enrollment and payout prompts."],
    ["Publish eligible originals", "Use original videos at least one minute long. Check whether a video was uploaded after enrollment and meets the program’s qualified-view rules."],
  ],
  instagram: [
    ["Check Professional Dashboard", "Use a professional account and check whether Gifts, branded content tools or other monetization features are available to your account and country."],
    ["Set up the feature and payouts", "Enable the eligible product and follow its payout prompts. Gifts and brand partnerships have separate terms."],
    ["Label paid relationships", "Use the paid partnership label wherever required and disclose each material connection."],
  ],
  facebook: [
    ["Check Content Monetization", "Open the Monetization area in Professional Dashboard or Meta Business Suite to see the programs available to your profile or Page."],
    ["Complete enrollment and payouts", "Follow the account’s enrollment steps, accept the program terms and complete payout setup."],
    ["Check video-level eligibility", "Review the status of your Reels or longer videos in your dashboard and address flagged rights or originality issues."],
  ],
  x: [
    ["Check Revenue Sharing eligibility", "Open Monetization in X settings and verify the current subscription, verified audience, impressions, region and account-standing requirements."],
    ["Enroll and connect payouts", "Follow the program enrollment steps, complete any identity verification and connect the payment provider shown in X."],
    ["Keep the account in good standing", "Follow the Creator Monetization Standards and avoid artificially inflating engagement."],
  ],
  snapchat: [
    ["Check account and invitation eligibility", "Review the current Monetization Program requirements for Public Profiles, location, age, account status and audience activity."],
    ["Complete onboarding if invited", "Use Snapchat’s official onboarding prompts and finish the payout and tax steps for your region."],
    ["Publish Spotlight videos at least 30 seconds long", "Check public Spotlight eligibility and the program’s content standards. A qualifying duration alone does not qualify your account."],
  ],
  linkedin: [
    ["Choose an available monetization path", "Check for a direct brand partnership or access to selected creator inventory such as BrandLink. Confirm availability before relying on revenue."],
    ["Agree on the partnership and rights", "Document payment terms, usage rights and approval to use any sponsored video as advertising."],
    ["Disclose the partnership", "Label sponsorships appropriately and follow LinkedIn’s professional content policies."],
  ],
  twitch: [
    ["Track Affiliate or Partner progress", "Use Creator Dashboard to check Affiliate progress or the Partner application criteria for your channel."],
    ["Complete onboarding", "Enable two-factor authentication, accept the monetized streamer agreement and provide payout and tax details when eligible."],
    ["Check VOD and clip rights", "Clear rights for live streams, archived VODs and clips separately, and apply required content classification labels."],
  ],
  pinterest: [
    ["Set up your creator presence", "Use a business account where needed and choose an affiliate or brand partnership whose terms permit Pinterest promotion."],
    ["Create original Pins", "Make Pins that add useful information. Confirm current format specs and match the Pin to the destination it links to."],
    ["Disclose commercial links", "Use Pinterest’s paid partnership label when appropriate and make affiliate relationships clear."],
  ],
};

const stepSources: Partial<Record<MonetizationPlatform, string>> = {
  youtube: youtubeEligibility, youtube_shorts: youtubeEligibility, twitch: affiliate,
};

export function initialMonetizationGuide(platform: MonetizationPlatform): MonetizationGuide {
  const rule = platformRules[platform];
  const [primary, secondary = primary] = rule.sources;
  const stepSource = stepSources[platform] ?? primary;
  return {
    confirmedAt: platformRulesReviewed,
    disqualifiers: [
      { title: "Reused, low-originality or undisclosed content", detail: rule.originality, source: primary },
      { title: "Advertiser-safety and sensitive claims", detail: rule.safety, source: secondary },
      { title: "Misleading packaging or restricted engagement", detail: rule.packaging, source: secondary },
      { title: "Uncleared music or footage", detail: rule.music, source: primary },
      ...(rule.min || rule.max ? [{ title: "Video outside the program’s duration rules", detail: rule.duration, source: primary }] : []),
    ],
    steps: startupSteps[platform].map(([title, detail]) => ({ title, detail, source: stepSource })),
  };
}

export function monetizationPolicySources(platform: MonetizationPlatform) {
  return [...new Set([...platformRules[platform].sources, ...(stepSources[platform] ? [stepSources[platform]!] : [])])];
}
