import { Progress } from "@/components/ui/progress";

export default function ProductionProgress({ percent, detail, status }: { percent: number; detail: string; status?: string }) {
  return <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
    <div className="flex justify-between gap-3 text-sm"><strong>Video production</strong><span>{percent}%</span></div>
    <Progress value={percent} aria-label="Video production progress" aria-valuenow={percent} aria-valuetext={`${percent}% of production steps complete`} />
    <p className="text-xs text-muted-foreground">{detail}</p>
    {status && <p role="status" className="text-sm">{status}</p>}
    {percent < 100 && <p className="text-xs text-muted-foreground">Based on saved production steps, not time remaining. Final assembly completes the bar.</p>}
  </div>;
}