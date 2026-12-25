import { useId } from "react";
import { formats, type ExplainerType } from "@/components/explainer/explainerTypes";

export default function ExplainerFormatPicker({ value, onChange, disabled }: {
  value: ExplainerType | null;
  onChange: (type: ExplainerType) => void;
  disabled?: boolean;
}) {
  const group = useId();
  return <fieldset className="min-w-0 space-y-2" disabled={disabled}>
    <legend className="text-sm font-medium">Explainer format</legend>
    <div className="grid gap-2 sm:grid-cols-2">
      {(Object.keys(formats) as ExplainerType[]).map(id => {
        const [Icon, name, description] = formats[id];
        return <label key={id} className="relative block">
          <input className="peer sr-only" type="radio" name={group} value={id} checked={value === id}
            onChange={() => onChange(id)} aria-label={name} aria-describedby={`${group}-${id}`} />
          <span className="flex h-full cursor-pointer items-start gap-2 rounded-xl border border-border bg-card p-3 text-left hover:border-primary/60 peer-checked:border-primary peer-checked:bg-primary/10 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:cursor-not-allowed peer-disabled:opacity-60">
            <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
            <span><strong className="block text-sm">{name}</strong>
              <span id={`${group}-${id}`} className="block text-xs text-muted-foreground">{description}</span></span>
          </span>
        </label>;
      })}
    </div>
  </fieldset>;
}
