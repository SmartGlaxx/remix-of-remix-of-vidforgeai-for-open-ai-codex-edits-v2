import { Button } from "@/components/ui/button";
import { hookBand, hookCriteria, hookLabels, hookStrategies, type HookPlan, type HookStrategy } from "../../../supabase/functions/_shared/hookIntelligence";

export default function HookQualityReport({ plan, busy, onStyle, onRewrite, onEdit, onReview, needsReview, hasAssets }: {
  plan?: HookPlan; busy?: boolean; onStyle: (style: HookStrategy) => void; onRewrite: () => void;
  onEdit: () => void; onReview?: () => void; needsReview?: boolean; hasAssets?: boolean;
}) {
  if (!plan) return <p className="text-xs text-muted-foreground">No hook report</p>;
  const { selected } = plan;
  const runners = [...new Set(plan.candidates.map(candidate => candidate.strategy))].filter(strategy=>strategy!==selected.strategy);
  const others = hookStrategies.filter(strategy=>strategy!==selected.strategy && !runners.includes(strategy));
  return <section aria-label="Hook Quality Report" className="space-y-4 rounded-xl border border-border bg-card p-4">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Hook Quality Report</h3>
      <p className="text-sm font-medium">{selected.score}/100 · {hookBand(selected.score)}</p>
    </header>
    {selected.status === "weak" && <div role="status" className="rounded-lg border border-border bg-muted p-3 text-sm">
      <strong>{selected.attempts >= 6 && selected.strategySource === "auto"
        ? "This opening failed the hook check after 5 tries and is likely weak."
        : "This opening is likely weak."}</strong>
      <ul className="mt-1 list-disc space-y-1 pl-5">{selected.failedChecks.map(check=><li key={check}>{check}</li>)}</ul>
    </div>}
    {needsReview && <p className="text-sm text-muted-foreground">The opening was edited. Review it to update the score.</p>}
    <dl className="grid gap-3 sm:grid-cols-2">
      <div><dt className="text-xs text-muted-foreground">Opening line</dt><dd className="text-sm">{selected.openingNarration || "Visual-first opening"}</dd></div>
      <div><dt className="text-xs text-muted-foreground">First picture</dt><dd className="text-sm">{selected.firstFrame}</dd></div>
    </dl>
    <div className="grid gap-3 sm:grid-cols-2">{hookCriteria.map(key=><div key={key} className="space-y-1">
      <p className="flex justify-between gap-2 text-xs font-medium">{hookLabels[key]} <span>{selected.ratings[key].score}/100</span></p>
      <div role="meter" aria-label={hookLabels[key]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={selected.ratings[key].score} className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-primary" style={{width:`${selected.ratings[key].score}%`}}/>
      </div>
      <p className="text-xs text-muted-foreground">{selected.ratings[key].reason}</p>
    </div>)}</div>
    <p className="text-xs text-muted-foreground">Scores are editorial judgement, not a prediction of views.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-xs font-medium">Change hook style
        <select value={selected.strategy} onChange={event=>onStyle(event.target.value as HookStrategy)} disabled={busy} className="max-w-full rounded-md border border-input bg-background p-2 text-sm">
          <option value={selected.strategy}>{selected.strategy}</option>
          {runners.length > 0 && <optgroup label="Scored runners-up">{runners.map(strategy=><option key={strategy}>{strategy}</option>)}</optgroup>}
          <optgroup label="Other styles">{others.map(strategy=><option key={strategy}>{strategy}</option>)}</optgroup>
        </select>
      </label>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRewrite}>Rewrite hook</Button>
      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onEdit}>Edit it myself</Button>
      {needsReview && onReview && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onReview}>Review my opening</Button>}
    </div>
    {(hasAssets || plan.sceneNeedsRegeneration) && <p className="text-xs text-muted-foreground">Changing this hook marks the first scene’s audio and pictures for regeneration. The saved export stays available.</p>}
  </section>;
}
