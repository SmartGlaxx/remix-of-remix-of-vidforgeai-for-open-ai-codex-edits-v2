import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { NarratorVoice } from "./VoiceSettings";

const locationLabels: Record<string, string> = {
  american: "United States", us: "United States", usa: "United States", british: "United Kingdom", uk: "United Kingdom",
  australian: "Australia", canadian: "Canada", indian: "India", nigerian: "Nigeria", irish: "Ireland",
  scottish: "Scotland", welsh: "Wales", "south african": "South Africa", "new zealand": "New Zealand",
};
export function accentLocation(voice: NarratorVoice) {
  const accent = voice.accent.trim();
  const key = accent.toLowerCase();
  return Object.prototype.hasOwnProperty.call(locationLabels, key) ? locationLabels[key] : accent || "Accent unspecified";
}

export function groupVoices(voices: NarratorVoice[]) {
  return (["male", "female", "other"] as const).map(gender => {
    const accents = new Map<string, { label: string; voices: NarratorVoice[] }>();
    for (const voice of voices.filter(item => (item.gender ?? "other") === gender)) {
      const label = accentLocation(voice);
      const key = label.normalize("NFKC").toLowerCase();
      if (!accents.has(key)) accents.set(key, { label, voices: [] });
      accents.get(key)!.voices.push(voice);
    }
    return { gender, accents: [...accents.values()].sort((a, b) => a.label.localeCompare(b.label)) };
  });
}

export function NarratorPicker({ voices, value, onChange, disabled }: {
  voices: NarratorVoice[]; value: string; onChange: (id: string) => void; disabled?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const groups = groupVoices(voices.filter(voice =>
    [voice.name, voice.accent, accentLocation(voice), voice.gender].join(" ").normalize("NFKC").toLowerCase().includes(search.trim().normalize("NFKC").toLowerCase())));
  return <div className="space-y-2">
    <span id={id} className="block text-sm font-medium">Narrator voice</span>
    <Popover open={open} onOpenChange={value => { setOpen(value); if (!value) setSearch(""); }}>
      <PopoverTrigger asChild><Button type="button" variant="outline" aria-labelledby={id} aria-describedby={`${id}-selected`} disabled={disabled} className="w-full justify-start truncate">
        <span id={`${id}-selected`} className="truncate">{voices.find(voice => voice.id === value)?.name ?? "Saved ElevenLabs voice"}</span>
      </Button></PopoverTrigger>
      <PopoverContent align="start" className="w-[min(36rem,calc(100vw-2rem))] space-y-3">
        <input aria-label="Search voices by name or accent" placeholder="Search name or accent" value={search} onChange={e => setSearch(e.target.value)}
          className="w-full rounded-md border border-input bg-background px-2 py-1 text-sm" />
        <div className="grid max-h-[min(55vh,22rem)] grid-cols-2 gap-3 overflow-y-auto">
          {groups.map(({ gender, accents }) => (gender !== "other" || accents.length > 0) && <section key={gender} className={gender === "other" ? "col-span-2" : "min-w-0"}>
            <h4 className="text-sm font-semibold">{gender === "male" ? "Male voices" : gender === "female" ? "Female voices" : "Default and unclassified voices"}</h4>
            {!accents.length && <p className="text-xs text-muted-foreground">No matching voices</p>}
            {accents.map(({ label, voices }) => <div key={label} className="mt-2">
              <h5 className="text-xs capitalize text-muted-foreground">{label}</h5>
              {voices.map(voice => <button type="button" key={voice.id} aria-pressed={value === voice.id} className="block w-full break-words rounded-md px-2 py-1 text-left text-sm hover:bg-accent aria-pressed:bg-accent"
                onClick={() => { onChange(voice.id); setOpen(false); setSearch(""); }}>{voice.name}</button>)}
            </div>)}
          </section>)}
        </div>
      </PopoverContent>
    </Popover>
  </div>;
}
