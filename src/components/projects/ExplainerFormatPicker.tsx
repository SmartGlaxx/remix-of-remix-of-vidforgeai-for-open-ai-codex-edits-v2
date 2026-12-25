import { useId } from "react";
import { formats, type ExplainerType } from "@/components/explainer/explainerTypes";

import { explainerArtwork, typeArtwork } from "./projectArt";

export function ProjectChoiceArtwork({ image }: { image: string }) {
  return <>
    <img src={image} alt="" loading="lazy" decoding="async" className="pointer-events-none absolute inset-0 -z-20 size-full object-cover" />
    <span aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/65 to-black/15" />
  </>;
}

export default function ExplainerFormatPicker({ value, onChange, disabled }: {
  value: ExplainerType | null;
  onChange: (type: ExplainerType) => void;
  disabled?: boolean;
}) {
  const group = useId();
  return <fieldset className="min-w-0 space-y-2" disabled={disabled}>
    <legend className="text-sm font-medium">Explainer format</legend>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {(Object.keys(formats) as ExplainerType[]).map(id => {
        const [Icon, name, description] = formats[id];
        return <label key={id} className="relative block">
          <input className="peer sr-only" type="radio" name={group} value={id} checked={value === id}
            onChange={() => onChange(id)} aria-label={name} aria-describedby={`${group}-${id}`} />
          <span className="relative isolate flex h-full min-h-36 cursor-pointer flex-col items-start justify-end gap-2 overflow-hidden rounded-xl border border-border bg-neutral-900 p-3 text-left text-white transition-colors hover:border-primary/70 peer-checked:border-primary peer-checked:ring-2 peer-checked:ring-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-60">
            <ProjectChoiceArtwork image={typeArtwork[id] ?? explainerArtwork} />
            <Icon aria-hidden className="size-5 shrink-0" />
            <span><strong className="block text-sm">{name}</strong>
              <span id={`${group}-${id}`} className="block text-xs text-white/90">{description}</span></span>
          </span>
        </label>;
      })}
    </div>
  </fieldset>;
}
