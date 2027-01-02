import { useId } from "react";

export type NarrationMode = "time_bound" | "full_scope";

export default function NarrationLengthMode({ value, onChange, disabled }: {
  value: NarrationMode;
  onChange: (value: NarrationMode) => void;
  disabled?: boolean;
}) {
  const help = useId();
  return <div className="grid gap-1">
    <label className="grid gap-1">Narration mode
      <select className="rounded-md border border-input bg-background px-3 py-2 text-sm" value={value} disabled={disabled}
        aria-describedby={help} onChange={event=>onChange(event.target.value === "full_scope" ? "full_scope" : "time_bound")}>
        <option value="time_bound">Fit to length</option>
        <option value="full_scope">Full depth</option>
      </select>
    </label>
    <p id={help} className="text-xs text-muted-foreground">{value === "full_scope"
      ? "Write the complete explanation. Use a cut for this video length and save the rest for a follow-up."
      : "Write the narration for the selected video length."}</p>
  </div>;
}
