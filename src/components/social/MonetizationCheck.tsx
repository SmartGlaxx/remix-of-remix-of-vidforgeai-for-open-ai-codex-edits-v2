import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { initialMonetizationGuide, type MonetizationGuide, type PolicyCard } from "../../../supabase/functions/_shared/monetizationGuide";
import { platformId, platformIds, platformRules, type MonetizationPlatform } from "../../../supabase/functions/_shared/monetizationPlatforms";

const field = "min-w-0 w-full rounded-md border border-input bg-background px-2 py-2";

export function MonetizationPlatformSelect({ value, onChange, optional, disabled }: {
  value?: MonetizationPlatform; onChange: (value?: MonetizationPlatform) => void; optional?: boolean; disabled?: boolean;
}) {
  return <label className="grid gap-1 text-sm">Target platform
    <select className={field} value={value ?? ""} disabled={disabled} onChange={e => onChange(platformId(e.target.value))}>
      {optional && <option value="">No platform selected</option>}
      {platformIds.map(id => <option key={id} value={id}>{platformRules[id].name}</option>)}
    </select>
  </label>;
}

export function MonetizationReminder({ value, onChange, disabled }: {
  value?: MonetizationPlatform; onChange: (value?: MonetizationPlatform) => void; disabled?: boolean;
}) {
  return <div className="space-y-1"><MonetizationPlatformSelect value={value} onChange={onChange} optional disabled={disabled} />
    {value && <Link className="text-xs text-primary underline" to={`/dashboard/social-readiness?tab=monetization&platform=${value}`}>Review active monetization guidance</Link>}
  </div>;
}

export default function MonetizationCheck({ defaultPlatform, preference, onPreference }: {
  defaultPlatform?: MonetizationPlatform; preference?: MonetizationPlatform; onPreference: (value?: MonetizationPlatform) => void;
}) {
  const [platform, setPlatform] = useState(defaultPlatform ?? preference ?? "youtube");
  const { data, isError, isPending } = useQuery({
    queryKey: ["monetization-policy-guide", platform], retry: false, staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<MonetizationGuide> => {
      const { data, error } = await supabase.functions.invoke("social-intelligence", {
        body: { action: "monetization_policy", platform },
      });
      if (error || !data || data.error || !Array.isArray(data.steps) || !Array.isArray(data.disqualifiers))
        throw new Error("Policy guide unavailable.");
      return data;
    },
  });
  const guide = data ?? initialMonetizationGuide(platform);
  const date = new Date(guide.confirmedAt);
  const formattedDate = Number.isFinite(date.valueOf())
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "long", ...(guide.confirmedAt.length === 10 ? { timeZone: "UTC" } : {}) }).format(date) : undefined;

  return <section className="workspace-card space-y-5" aria-label="Monetization Check">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <MonetizationPlatformSelect value={platform} onChange={value => {
        if (!value) return;
        setPlatform(value);
        if (preference === platform) onPreference(value);
      }} />
      {formattedDate && <p className="text-sm text-muted-foreground">Last confirmed <time dateTime={guide.confirmedAt}>{formattedDate}</time></p>}
    </div>
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" checked={preference === platform} onChange={e => onPreference(e.target.checked ? platform : undefined)} />
      Set this as the default platform for new titles &amp; videos
    </label>
    {isPending && <p role="status" className="text-sm text-muted-foreground">Looking for the latest confirmed guide…</p>}
    {isError && <p role="status" className="text-sm text-muted-foreground">Showing the bundled guide. The latest confirmation could not be loaded.</p>}
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <PolicyList title="What can make content ineligible" cards={guide.disqualifiers} />
      <PolicyList title="Steps to monetize" cards={guide.steps} ordered />
    </div>
    <p className="text-xs text-muted-foreground">Official sources are checked monthly. Confirm current account eligibility and rules on the platform before publishing.</p>
  </section>;
}

function PolicyList({ title, cards, ordered = false }: { title: string; cards: PolicyCard[]; ordered?: boolean }) {
  const List = ordered ? "ol" : "ul";
  return <section className="min-w-0 space-y-3" aria-label={title}>
    <h3 className="text-xl font-semibold">{title}</h3>
    <List className="space-y-2">
      {cards.map((card, index) => <li key={index} className="space-y-1 rounded-lg border border-border bg-background p-4">
        <h4 className="text-base font-semibold">{ordered ? `${index + 1}. ` : ""}{card.title}</h4>
        <p className="text-sm leading-relaxed text-muted-foreground">{card.detail}</p>
        {/^https:\/\//.test(card.source) && <a className="text-xs text-primary underline" href={card.source} target="_blank" rel="noreferrer">Official source</a>}
      </li>)}
    </List>
  </section>;
}
