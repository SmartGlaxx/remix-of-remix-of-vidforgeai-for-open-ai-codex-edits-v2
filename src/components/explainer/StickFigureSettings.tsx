import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { castColors, presetMarker, stickAges, stickCastIds, stickPresetIds, stickPresets, stickWorlds, type StickCharacter, type StickFigures } from "../../../supabase/functions/_shared/stickFigures";

const selectClass = "h-10 w-full rounded-md border border-input bg-background px-2";
const clothing = ["T-shirt", "Hoodie", "Cardigan", "Blazer", "Dress", "Work jacket", "Coat"];

function Choice<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
}) {
  return <label className="block space-y-1 text-sm">
    <span>{label}</span>
    <select className={selectClass} value={value} onChange={event => onChange(event.target.value as T)}>
      {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{String(name)}</option>)}
    </select>
  </label>;
}

export default function StickFigureSettings({ value, onChange, disabled }: {
  value: StickFigures;
  onChange: (value: StickFigures) => void;
  disabled: boolean;
}) {
  function update(id: StickCharacter["id"], patch: Partial<StickCharacter>) {
    onChange({ ...value, cast: value.cast.map(person => person.id === id ? { ...person, ...patch } : person) });
  }

  function addCharacter() {
    const id = stickCastIds.find(id => !value.cast.some(person => person.id === id));
    if (!id) return;
    const color = castColors.find(color => !value.cast.some(person => person.color.toUpperCase() === color)) ?? castColors[stickCastIds.indexOf(id)];
    onChange({ ...value, cast: [...value.cast, {
      id, name: `Character ${id}`, color, garment: "T-shirt", age: "adult", role: "", nationality: "", marker: "",
    }] });
  }

  const colorWardrobe = value.preset === "expressive-wardrobe";
  return <fieldset className="space-y-4 rounded-xl border border-border p-4" disabled={disabled}>
    <legend className="px-1 text-sm font-semibold">Stick figure style and cast</legend>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5" aria-label="Stick figure styles" role="group">
      {stickPresetIds.map(id => <Button key={id} type="button" variant="outline" aria-pressed={value.preset === id}
        className="h-auto flex-col items-start overflow-hidden whitespace-normal p-0 text-left aria-pressed:border-primary aria-pressed:ring-1 aria-pressed:ring-primary"
        onClick={() => onChange({ ...value, preset: id })}>
        <img className="aspect-video w-full object-cover" src={`/stick-figures/${id}.webp`} alt="" loading="lazy" width={480} height={270} />
        <span className="px-2 pb-2 text-xs">{stickPresets[id].name}</span>
      </Button>)}
    </div>
    <p className="text-sm text-muted-foreground">{stickPresets[value.preset].rule}</p>
    <div className="max-w-xs">
      <Choice label="World" value={value.world} options={stickWorlds} onChange={world => onChange({ ...value, world })} />
    </div>
    <div className="space-y-2">
      <h4 className="text-sm font-semibold">Recurring characters</h4>
      <p className="text-sm text-muted-foreground">Use the same names in your narration. Each character keeps their identifying details as their expressions change.</p>
      {value.cast.map(person => <details key={person.id} className="space-y-3 rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">
          {colorWardrobe && <span className="mr-2 inline-block size-3 rounded-full border align-middle" style={{ backgroundColor: person.color }} aria-hidden />}
          {person.name.trim() || `Character ${person.id}`} · {colorWardrobe ? person.garment : person.marker || presetMarker(value.preset, person.id)}
        </summary>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">Name<Input value={person.name} maxLength={48} onChange={e => update(person.id, { name: e.target.value })} /></label>
          {colorWardrobe && <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="block space-y-1 text-sm">Clothing
              <select className={selectClass} value={person.garment} onChange={e => update(person.id, { garment: e.target.value })}>
                {clothing.map(garment => <option key={garment}>{garment}</option>)}
              </select>
            </label>
            <label className="block space-y-1 text-sm">Clothing color
              <Input type="color" className="w-full" value={person.color} onChange={e => update(person.id, { color: e.target.value })} />
            </label>
          </div>}
          <Choice label="Age" value={person.age} options={stickAges} onChange={age => update(person.id, { age })} />
          <label className="block space-y-1 text-sm">Role or status<Input value={person.role} placeholder="e.g. mayor or student" maxLength={64} onChange={e => update(person.id, { role: e.target.value })} /></label>
          <label className="block space-y-1 text-sm">Nationality or background<Input value={person.nationality} placeholder="e.g. Nigerian" maxLength={64} onChange={e => update(person.id, { nationality: e.target.value })} /></label>
          <label className="block space-y-1 text-sm">Distinctive detail<Input value={person.marker} placeholder={colorWardrobe ? "e.g. round glasses" : presetMarker(value.preset, person.id)} maxLength={64} onChange={e => update(person.id, { marker: e.target.value })} /></label>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...value, cast: value.cast.filter(item => item.id !== person.id) })}>Remove {person.name || `character ${person.id}`}</Button>
      </details>)}
      <Button type="button" size="sm" variant="outline" disabled={value.cast.length >= stickCastIds.length} onClick={addCharacter}>Add character</Button>
    </div>
  </fieldset>;
}
