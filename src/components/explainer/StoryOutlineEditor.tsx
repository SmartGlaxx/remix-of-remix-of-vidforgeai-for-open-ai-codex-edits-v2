import type { ChapterDraft, StoryOutline } from "../../../supabase/functions/_shared/explainerPlan";

const field = "w-full rounded-md border bg-background px-3 py-2";

export function StoryOutlineEditor({ story, disabled, onChange }: {
  story: ChapterDraft; disabled: boolean; onChange: (outline: StoryOutline) => void;
}) {
  const { outline } = story;
  return <details open={story.chapters.length === 0} className="space-y-3 rounded-xl border border-border p-3">
    <summary className="cursor-pointer font-medium">Master outline · {outline.chapters.length} {outline.chapters.length === 1 ? "chapter" : "chapters"}</summary>
    <fieldset disabled={disabled} aria-label="Master outline" className="space-y-3">
      <p className="text-xs text-muted-foreground">Narrator · {outline.voice.persona} · {outline.voice.tone}. About {outline.targetWords} spoken words.</p>
      <label className="ws-field">Hook<textarea className={field} rows={2} maxLength={600} value={outline.hook} onChange={e => onChange({ ...outline, hook:e.target.value })}/></label>
      {outline.chapters.map((chapter, i) => {
        const edit = (changes: Partial<typeof chapter>) => onChange({
          ...outline, chapters: outline.chapters.map((item, j) => i === j ? { ...item, ...changes } : item),
        });
        return <fieldset key={i} className="space-y-2 rounded-lg border border-border p-3">
          <legend className="px-1 text-sm font-medium">Chapter {i + 1}</legend>
          <label className="ws-field">Chapter {i + 1} title<input className={field} maxLength={100} value={chapter.title} onChange={e => edit({ title:e.target.value })}/></label>
          <label className="ws-field">Key points<textarea className={field} rows={3} value={chapter.beats.join("\n")} onChange={e => edit({ beats:e.target.value.split("\n").slice(0, 9).map(line => line.slice(0, 320)) })}/></label>
          <label className="ws-field">Transition<textarea className={field} rows={2} maxLength={320} value={chapter.transition} onChange={e => edit({ transition:e.target.value })}/></label>
        </fieldset>;
      })}
      <label className="ws-field">Ending takeaway<textarea className={field} rows={2} maxLength={600} value={outline.takeaway} onChange={e => onChange({ ...outline, takeaway:e.target.value })}/></label>
    </fieldset>
  </details>;
}
