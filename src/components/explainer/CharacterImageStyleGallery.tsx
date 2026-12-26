import { Check } from "lucide-react";
import { DialogClose } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { characterImageStyle, characterImageStyleGroups, type CharacterImageStyleId } from "../../../supabase/functions/_shared/characterImageStyles";
import { characterStyleSample } from "../../../supabase/functions/_shared/characterImageStyleSamples";

export default function CharacterImageStyleGallery({ value, styles, onChange }: {
  value?: CharacterImageStyleId;
  styles?: readonly CharacterImageStyleId[];
  onChange: (value?: CharacterImageStyleId) => void;
}) {
  const groups = styles ? [{ label: "Choose one style for the whole film", styles: styles.map(id => characterImageStyle(id)!) }] : characterImageStyleGroups;
  return <div className="min-h-0 overflow-y-auto overscroll-contain pr-2">
    {groups.map(group => <section key={group.label} className="mb-5">
      <h3 className="mb-2 text-sm font-semibold">{group.label}</h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
        {group.styles.map(style => <DialogClose key={style.id} asChild>
          <button type="button" aria-pressed={value === style.id} onClick={() => onChange(style.id)}
            className={cn("relative overflow-hidden rounded-lg border bg-card text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              value === style.id && "border-primary ring-1 ring-primary")}>
            <img alt="" loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover"
              src={`data:image/webp;base64,${characterStyleSample(style.id)}`} />
            {value === style.id && <Check aria-hidden="true" className="absolute right-2 top-2 h-5 w-5 rounded-full bg-primary p-0.5 text-primary-foreground" />}
            <span className="block px-2 py-2 text-xs font-medium">{style.name}</span>
          </button>
        </DialogClose>)}
      </div>
    </section>)}
  </div>;
}
