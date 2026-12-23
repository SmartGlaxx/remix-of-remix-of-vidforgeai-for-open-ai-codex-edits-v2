import type { ReactNode } from "react";

/** A titled surface from the workspace design: a header row with optional actions, then its content. */
export function Panel({ title, action, children, className = "" }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`ws-panel ${className}`}><div className="ws-panel-head"><h3>{title}</h3>{action}</div>{children}</section>;
}
/** The heading used at the top of a step card: an optional step number, the title, a line of guidance and actions. */
export function CardHead({ step, title, action, children }: { step?: number; title: string; action?: ReactNode; children?: ReactNode }) {
  return <div className="card-head"><div className="min-w-0"><h3 className="font-bold">{step !== undefined && <span aria-hidden>{step} · </span>}{title}</h3>{children && <p className="text-sm text-muted-foreground">{children}</p>}</div>{action}</div>;
}
export function Pill({ tone, children }: { tone?: "ok" | "warn" | "iris"; children: ReactNode }) {
  return <span className="ws-pill" data-tone={tone}>{children}</span>;
}
export function Kv({ label, children }: { label: string; children: ReactNode }) {
  return <div className="ws-kv"><span>{label}</span><strong>{children}</strong></div>;
}
export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="ws-empty">{icon}<h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}
export const pad2 = (n: number) => String(n).padStart(2, "0");
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${pad2(Math.round(seconds % 60))}`;
