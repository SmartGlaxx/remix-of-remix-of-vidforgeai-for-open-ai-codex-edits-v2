import { useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Clapperboard, Film, FolderPlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import TitleField from "@/components/social/TitleField";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useProject } from "@/contexts/ProjectContext";
import { useDirectorProjects } from "./DirectorProjects";
import { createProject, projectPath, PROJECT_CATEGORIES, type ProjectCategory } from "./storyProjects";

const icons = { director: Clapperboard, explainer: Film };

/** Names a project (a name is required), then creates it in the chosen category and opens it. */
export default function NewProjectButton({ className, compact = false, label = "New project", children }: { className?: string; compact?: boolean; label?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState<ProjectCategory | null>(null);
  const [error, setError] = useState("");
  const { studioBusy, sequenceBusy } = useProject();
  const director = useDirectorProjects();
  const navigate = useNavigate();
  // A title chosen in Social Readiness Lab arrives as ?title= and names the new video.
  const [params] = useSearchParams();
  const chosenTitle = (params.get("title") ?? "").trim().slice(0, 200);
  const rendering = studioBusy || sequenceBusy;

  const name = title.replace(/\s+/g, " ").trim();

  async function create(category: ProjectCategory) {
    if (!name) return;
    setCreating(category); setError("");
    try {
      const project = await createProject({ title: name, category });
      setOpen(false); setTitle("");
      navigate(projectPath(project));
      if (category === "director") director.open(project);
    } catch {
      setError("The project could not be created. Check your connection and try again.");
    } finally { setCreating(null); }
  }

  return <>
    <Button className={className} aria-label={label} size={compact ? "sm" : "default"} onClick={() => { setError(""); if (chosenTitle && !title) setTitle(chosenTitle); setOpen(true); }}>{children ?? <><FolderPlus size={16} />{label}</>}</Button>
    <Dialog open={open} onOpenChange={(next) => { if (!creating) setOpen(next); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>New project</DialogTitle>
          <DialogDescription>Name it, then choose where it belongs. The project is created straight away and saved as you work.</DialogDescription></DialogHeader>
        <TitleField label="Project name" className="grid gap-1 text-sm font-medium" maxLength={200} value={title} disabled={!!creating} onChange={setTitle} required placeholder="For example: How compound interest works" />
        {!name && <p className="text-xs text-muted-foreground">Enter a name to choose where the video belongs.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {PROJECT_CATEGORIES.map(({ id, label, description }) => {
            const Icon = icons[id];
            const blocked = id === "director" && rendering;
            return <button key={id} type="button" disabled={!!creating || blocked || !name} onClick={() => void create(id)}
              className="flex flex-col items-start gap-2 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60">
              {creating === id ? <Loader2 className="size-6 animate-spin text-primary" /> : <Icon aria-hidden className="size-6 text-primary" />}
              <strong>{label}</strong>
              <span className="text-xs text-muted-foreground">{blocked ? "Wait for the current render to finish before starting another film." : description}</span>
            </button>;
          })}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  </>;
}
