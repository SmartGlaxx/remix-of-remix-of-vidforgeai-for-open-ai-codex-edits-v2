import { useContext } from "react";
import { AuthContext } from "@/contexts/authState";
import { preferredPlatform } from "@/components/social/monetizationPreference";
import { platformId } from "../../../supabase/functions/_shared/monetizationPlatforms";
import { useId, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Clapperboard, Film, FolderPlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import TitleField from "@/components/social/TitleField";
import { explainerTypeName, type ExplainerType } from "@/components/explainer/explainerTypes";
import { useProject } from "@/contexts/ProjectContext";
import { useDirectorProjects } from "./DirectorProjects";
import ExplainerFormatPicker, { ProjectChoiceArtwork } from "./ExplainerFormatPicker";
import { directorArtwork, explainerArtwork } from "./projectArt";
import { createProject, projectPath, PROJECT_CATEGORIES, type ProjectCategory } from "./storyProjects";

const icons = { director: Clapperboard, explainer: Film };
const directorBusyMessage = "Wait for the current render to finish before starting another film.";

type Props = {
  className?: string;
  compact?: boolean;
  label?: string;
  children?: ReactNode;
  initialCategory?: ProjectCategory;
  initialType?: ExplainerType;
};

/** Creates a named project with its format before opening the workspace. */
export default function NewProjectButton({
  className, compact = false, label = "New project", children, initialCategory, initialType,
}: Props) {
  const categoryId = useId();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [choosingExplainer, setChoosingExplainer] = useState(false);
  const [selectedType, setSelectedType] = useState<ExplainerType | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const { studioBusy, sequenceBusy } = useProject();
  const director = useDirectorProjects();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const user = useContext(AuthContext)?.user?.id;
  const target = platformId(params.get("platform")) ?? preferredPlatform(user);
  const chosenTitle = (params.get("title") ?? "").trim().slice(0, 200);
  const rendering = studioBusy || sequenceBusy;
  const name = title.replace(/\s+/g, " ").trim();
  const category = initialCategory ?? (initialType || choosingExplainer ? "explainer" : undefined);
  const format = initialType ?? selectedType;
  const blocked = category === "director" && rendering;
  const ready = !!name && !creating && (category === "director" ? !rendering : category === "explainer" && !!format);

  async function create(choice: { category: "director" } | { category: "explainer"; project_type: ExplainerType }) {
    if (!name || creating || (choice.category === "director" && rendering)) return;
    setCreating(true);
    setError("");
    try {
      const project = await createProject({ title: name, ...choice, ...(target ? {
        state: choice.category === "director" ? { scriptDraft: { monetizationPlatform: target } } : { form: { monetizationPlatform: target } },
      } : {}) });
      setOpen(false);
      setTitle("");
      navigate(projectPath(project));
      if (choice.category === "director") director.open(project);
    } catch {
      setError("The project could not be created. Check your connection and try again.");
    } finally {
      setCreating(false);
    }
  }

  return <>
    <Button className={className} aria-label={label} size={compact ? "sm" : "default"} onClick={() => {
      setError("");
      setChoosingExplainer(false);
      setSelectedType(null);
      if (chosenTitle && !title) setTitle(chosenTitle);
      setOpen(true);
    }}>{children ?? <><FolderPlus size={16} />{label}</>}</Button>
    <Dialog open={open} onOpenChange={next => { if (!creating) setOpen(next); }}>
      <DialogContent className={`max-h-[90vh] w-[calc(100%_-_2rem)] overflow-y-auto rounded-xl ${category === "director" || initialType ? "sm:max-w-xl" : "sm:max-w-4xl"}`}>
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>{category === "director" ? "Name your Short Film."
            : initialType ? `Name your ${explainerTypeName(initialType)} project.`
            : category === "explainer" ? "Name your video and choose an explainer format." : "Name your video and choose Director or Explainer."}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={event => {
          event.preventDefault();
          if (!ready) return;
          if (category === "director") void create({ category });
          else if (category === "explainer" && format) void create({ category, project_type: format });
        }}>
          <TitleField label="Project name" className="grid gap-1 text-sm font-medium" maxLength={200} value={title}
            disabled={creating} onChange={setTitle} required placeholder="For example: How compound interest works" />
          {!category && <div className="grid gap-3 sm:grid-cols-2">
            {PROJECT_CATEGORIES.map(({ id, label, description }) => {
              const Icon = icons[id];
              const directorBlocked = id === "director" && rendering;
              return <button key={id} type="button" aria-label={label} aria-describedby={`${categoryId}-${id}`} disabled={creating || directorBlocked || !name}
                onClick={() => {
                  if (id === "director") void create({ category: id });
                  else { setError(""); setChoosingExplainer(true); }
                }}
                className="relative isolate flex min-h-44 flex-col items-start justify-end gap-2 overflow-hidden rounded-xl border border-border bg-neutral-900 p-4 text-left text-white transition-colors hover:border-primary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60">
                <ProjectChoiceArtwork image={id === "director" ? directorArtwork : explainerArtwork} />
                {creating && id === "director" ? <Loader2 aria-hidden className="size-6 animate-spin text-primary" /> : <Icon aria-hidden className="size-6 text-primary" />}
                <strong>{label}</strong>
                <span id={`${categoryId}-${id}`} className="text-xs text-white/90">{directorBlocked ? directorBusyMessage : description}</span>
              </button>;
            })}
          </div>}
          {category === "explainer" && !initialType &&
            <ExplainerFormatPicker value={selectedType} onChange={setSelectedType} disabled={creating} />}
          {blocked && <p role="status" className="text-sm text-muted-foreground">{directorBusyMessage}</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {category && <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!ready}>{creating && <Loader2 aria-hidden className="size-4 animate-spin" />}Create project</Button>
            {choosingExplainer && <Button type="button" variant="ghost" disabled={creating} onClick={() => {
              setChoosingExplainer(false);
              setError("");
            }}>Back to video categories</Button>}
          </div>}
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
