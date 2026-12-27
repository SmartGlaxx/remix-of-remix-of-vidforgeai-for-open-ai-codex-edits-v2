import { useCallback, useId, useState, type SetStateAction } from "react";
import { Input } from "@/components/ui/input";

const MAX_SECONDS = 1800;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function durationLabel(seconds: number) {
  if (seconds < 60) return `${seconds} seconds`;
  const remainder = seconds % 60;
  return `${Math.floor(seconds / 60)} min${remainder ? ` ${remainder} sec` : ""}`;
}

function parseDuration(value: string, minimum: number) {
  const text = value.trim();
  const clockTime = /^(\d+):([0-5]\d)$/.exec(text);
  const seconds = clockTime ? Number(clockTime[1]) * 60 + Number(clockTime[2]) : /^\d+$/.test(text) ? Number(text) : NaN;
  return Number.isInteger(seconds) && seconds >= minimum && seconds <= MAX_SECONDS ? seconds : null;
}

export function useVideoDuration(initialSeconds: number, minimum: number) {
  const [target, setTarget] = useState({ seconds: initialSeconds, input: null as string | null });
  const setSeconds = useCallback((value: SetStateAction<number>) => {
    setTarget(current => {
      const seconds = typeof value === "function" ? value(current.seconds) : value;
      return seconds === current.seconds && typeof value === "function" ? current : { seconds, input: null };
    });
  }, []);
  const setInput = (input: string) => {
    const seconds = parseDuration(input, minimum);
    setTarget(current => ({ seconds: seconds ?? current.seconds, input }));
  };
  const error = target.input !== null && parseDuration(target.input, minimum) === null
    ? `Enter a length from ${clock(minimum)} to ${clock(MAX_SECONDS)} in minutes:seconds or whole seconds.`
    : undefined;
  return { ...target, setSeconds, setInput, error };
}

type Duration = ReturnType<typeof useVideoDuration>;

export function CustomVideoDuration({ duration, disabled, onChange }: {
  duration: Duration; disabled?: boolean; onChange?: () => void;
}) {
  const id = useId();
  const messageId = id + "-help";
  return <div className="grid gap-1">
    <label htmlFor={id}>Custom length</label>
    <Input id={id} type="text" value={duration.input ?? clock(duration.seconds)} placeholder="2:45 or 165" maxLength={12}
      disabled={disabled} aria-describedby={messageId} aria-invalid={!!duration.error} onChange={event => {
        duration.setInput(event.target.value);
        onChange?.();
      }} />
    <span id={messageId} className={duration.error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
      {duration.error ?? "Enter minutes:seconds or whole seconds, for example 2:45 or 165."}
    </span>
  </div>;
}

export default function VideoDurationPicker({ label, presets, duration, disabled, onChange, selectClassName }: {
  label: string; presets: readonly number[]; duration: Duration; disabled?: boolean; onChange?: () => void; selectClassName: string;
}) {
  const custom = duration.input !== null || !presets.includes(duration.seconds);
  return <div className="grid min-w-0 gap-2">
    <label className="grid gap-1">{label}
      <select className={selectClassName} disabled={disabled} value={custom ? "custom" : duration.seconds} onChange={event => {
        if (event.target.value === "custom") duration.setInput(clock(duration.seconds));
        else duration.setSeconds(Number(event.target.value));
        onChange?.();
      }}>
        {presets.map(seconds => <option key={seconds} value={seconds}>{durationLabel(seconds)}</option>)}
        <option value="custom">Custom</option>
      </select>
    </label>
    {custom && <CustomVideoDuration duration={duration} disabled={disabled} onChange={onChange} />}
    <p className="text-xs text-muted-foreground">Target only. The finished length follows the narration and pacing.</p>
  </div>;
}
