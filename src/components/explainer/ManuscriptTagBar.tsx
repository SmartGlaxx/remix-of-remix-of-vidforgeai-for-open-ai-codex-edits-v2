import { useId, useRef, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const tags = ["[pause]", "[sigh]", "[cough]", "[whisper]", "[laugh]", "[gasp]", "[clear throat]"];

export function ManuscriptTagBar({ textarea, onChange, disabled }: {
  textarea: RefObject<HTMLTextAreaElement>;
  onChange: (line: string) => void;
  disabled?: boolean;
}) {
  function insert(tag: string) {
    const input = textarea.current;
    if (!input || input.disabled) return;
    const { value, selectionStart: start, selectionEnd: end } = input;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const addition = (before && !/\s$/.test(before) ? " " : "") + tag + (after && !/^\s/.test(after) ? " " : "");
    if (input.maxLength >= 0 && before.length + addition.length + after.length > input.maxLength) return;
    onChange(before + addition + after);
    requestAnimationFrame(() => {
      if (!input.isConnected) return;
      input.focus();
      input.setSelectionRange(start + addition.length, start + addition.length);
    });
  }

  return <div role="group" aria-label="Narration audio tags" className="flex flex-wrap gap-1">
    {tags.map(tag => <Button key={tag} type="button" variant="outline" size="sm" disabled={disabled}
      onMouseDown={event => event.preventDefault()} onClick={() => insert(tag)}>{tag}</Button>)}
  </div>;
}

export function ManuscriptLine({ label, wordCount, line, onChange, disabled, rows = 3, maxLength = 1000 }: {
  label: string;
  wordCount?: string;
  rows?: number;
  maxLength?: number;
  line: string;
  onChange: (line: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);
  return <div className="space-y-2">
    <div className="flex flex-wrap items-baseline gap-x-2">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {wordCount && <span className="text-xs text-muted-foreground">{wordCount}</span>}
    </div>
    <ManuscriptTagBar textarea={textarea} onChange={onChange} disabled={disabled} />
    <Textarea id={id} ref={textarea} value={line} onChange={event => onChange(event.target.value)}
      rows={rows} maxLength={maxLength} disabled={disabled} />
  </div>;
}
