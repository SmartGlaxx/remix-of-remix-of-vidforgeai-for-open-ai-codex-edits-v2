import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { FolderPlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import TitleField from "@/components/social/TitleField";

/** Shown in place of a video-making page until the video has a name, because unnamed work has no project to be saved in. */
export default function ProjectNameGate({ kind, initialTitle = "", onSubmit, fields, ready = true }: {
  kind: string;
  initialTitle?: string;
  onSubmit: (title: string) => Promise<void>;
  fields?: ReactNode;
  ready?: boolean;
}) {
  const [title, setTitle] = useState(initialTitle.slice(0, 200));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const name = title.replace(/\s+/g, " ").trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name || !ready || saving) return;
    setSaving(true); setError("");
    try { await onSubmit(name); }
    catch { setError("The video could not be saved. Check your connection and try again."); setSaving(false); }
  }

  return <form onSubmit={submit} aria-labelledby="name-gate-heading" className="ws-panel mx-auto mt-6 grid w-full max-w-xl gap-4 p-5 sm:p-7">
    <div className="grid gap-1">
      <h2 id="name-gate-heading" className="text-xl font-semibold tracking-tight">Name your video first</h2>
      <p className="text-sm text-muted-foreground">Every {kind} is saved under its name, so nothing you write or generate is lost. You can reopen it from Projects at any time.</p>
    </div>
    <TitleField label="Video name" className="grid gap-1 text-sm font-medium" maxLength={200} value={title} onChange={setTitle} disabled={saving} required placeholder="For example: How compound interest works" />
    {fields && <fieldset className="min-w-0" disabled={saving}>{fields}</fieldset>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={!name || !ready || saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <FolderPlus size={16} />}Save and continue</Button>
      <Link to="/dashboard/projects" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">Open a saved video instead</Link>
    </div>
  </form>;
}
