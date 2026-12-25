import { useState } from "react";
import { whiteboardPreviewArt } from "./whiteboardPreviewArt";
import { Input } from "@/components/ui/input";
import { getWhiteboardStyle, whiteboardStyleCategories, whiteboardStyles } from "./whiteboardStyles.mjs";

export function WhiteboardStylePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const visible = whiteboardStyles.filter(style =>
    (category === "All" || style.category === category) &&
    `${style.name} ${style.description}`.toLowerCase().includes(query));
  return <fieldset className="space-y-3">
    <legend className="font-medium">Whiteboard image type</legend>
    <p className="text-sm text-muted-foreground">Selected: {getWhiteboardStyle(value).name}</p>
    <Input aria-label="Search image types" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search image types" />
    <div role="group" aria-label="Image style categories" className="flex flex-wrap gap-2">
      {["All", ...whiteboardStyleCategories].map(name => <button key={name} type="button" aria-pressed={category === name}
        onClick={() => setCategory(name)} className={`stage-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${category === name ? "border-primary bg-primary/10" : ""}`}>
        {name}
      </button>)}
    </div>
    <div role="group" aria-label="Image types" className="grid max-h-96 grid-cols-1 gap-2 overflow-y-auto p-1 sm:grid-cols-2">
      {visible.map(style => <button key={style.id} type="button" aria-pressed={value === style.id} aria-label={style.name}
        onClick={() => onChange(style.id)}
        className={`rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${value === style.id ? "border-primary bg-primary/10" : "border-border bg-card hover:border-primary/60"}`}>
        <img src={whiteboardPreviewArt[style.id]} alt="" loading="lazy" decoding="async" width={384} height={216}
          className="mb-2 aspect-video w-full rounded-md bg-white object-cover" />
        <span className="block text-sm font-medium">{style.name}</span>
        <span className="block text-xs text-muted-foreground">{style.description}</span>
      </button>)}
      {!visible.length && <p role="status" className="p-2 text-sm text-muted-foreground">No matching image types.</p>}
    </div>
  </fieldset>;
}
