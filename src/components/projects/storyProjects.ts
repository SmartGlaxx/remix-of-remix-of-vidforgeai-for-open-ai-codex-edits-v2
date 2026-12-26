import { retiredCharacterFormats } from "@/components/explainer/explainerTypes";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export type ProjectCategory = "director" | "explainer";
export type StoryProjectSummary = { id: string; title: string; category: ProjectCategory; project_type: string | null; progress: string; updated_at: string };
export type StoryProject = StoryProjectSummary & { state: Record<string, any>; caption_config: Record<string, any> | null };

export const PROJECT_CATEGORIES: { id: ProjectCategory; label: string; description: string }[] = [
  { id: "director", label: "Director", description: "Script, storyboard and direct every shot of a film yourself." },
  { id: "explainer", label: "Explainer", description: "Pick an explainer type, such as Character Animation or Whiteboard, and let the studio build it." },
];

/** Where a project opens: Director films start at the script, explainers open their own studio page. */
export function projectPath(project: Pick<StoryProjectSummary, "id" | "category">) {
  return project.category === "director" ? "/dashboard/script" : `/dashboard/explainer?project=${project.id}`;
}

const SUMMARY = "id,title,category,project_type,progress,updated_at";

export type ProjectFilters = { search?: string; category?: ProjectCategory; type?: string };

export async function listProjects(limit: number, filters: ProjectFilters = {}) {
  let query = supabase.from("story_projects").select(SUMMARY, { count: "exact" });
  if (filters.category) query = query.eq("category", filters.category);
  if (filters.type === "character") query = query.in("project_type", ["character", ...retiredCharacterFormats]);
  else if (filters.type) query = query.eq("project_type", filters.type);
  // Escape the pattern characters so a typed % or _ is matched literally.
  if (filters.search?.trim()) query = query.ilike("title", `%${filters.search.trim().replace(/[\\%_]/g, "\\$&")}%`);
  const { data, error, count } = await query.order("updated_at", { ascending: false }).order("id").range(0, limit - 1);
  if (error) throw new Error(error.message);
  return { projects: (data ?? []) as StoryProjectSummary[], total: count ?? 0 };
}

export async function fetchProject(id: string) {
  const { data, error } = await supabase.from("story_projects").select(`${SUMMARY},state,caption_config`).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as StoryProject | null;
}

type ProjectKind = { category: "director"; project_type?: never } | { category: "explainer"; project_type: string };

export async function createProject(input: ProjectKind & { title: string; state?: Record<string, unknown>; progress?: string; caption_config?: unknown }) {
  const { data, error } = await supabase.from("story_projects")
    .insert({ title: input.title.trim().slice(0, 200), category: input.category, state: (input.state ?? {}) as Json, progress: input.progress ?? "",
      ...(input.category === "explainer" ? { project_type: input.project_type } : {}), ...(input.caption_config ? { caption_config: input.caption_config as Json } : {}) })
    .select(`${SUMMARY},state,caption_config`).single();
  if (error) throw new Error(error.message);
  return data as StoryProject;
}

/** The name a separately kept version gets: "Launch" becomes "Launch-2", then "Launch-3", skipping names already used. */
export function versionTitle(title: string, taken: string[]) {
  const base = (title.trim().replace(/-\d+$/, "") || "Untitled project").slice(0, 190);
  const used = new Set(taken.map((name) => name.trim().toLowerCase()));
  let n = 2;
  while (used.has(`${base}-${n}`.toLowerCase())) n++;
  return `${base}-${n}`;
}

/** Keeps a version of a project as its own project, named after the original. */
export async function createVersion(source: { title: string; project_type: string; state: Record<string, unknown>; caption_config?: unknown; progress?: string }) {
  const base = source.title.trim().replace(/-\d+$/, "") || "Untitled project";
  const { data, error } = await supabase.from("story_projects").select("title").ilike("title", `${base.replace(/[\\%_]/g, "\\$&")}%`).order("title").range(0, 499);
  if (error) throw new Error(error.message);
  return createProject({ title: versionTitle(source.title, (data ?? []).map((row) => row.title)), category: "explainer", project_type: source.project_type, state: source.state, caption_config: source.caption_config, progress: source.progress ?? "Earlier version" });
}

export async function updateProject(id: string, patch: { project_type?: string; progress?: string; state?: unknown; caption_config?: unknown }) {
  const { error } = await supabase.from("story_projects").update(patch as { state?: Json }).eq("id", id);
  if (error) throw new Error(error.message);
}

let accessToken = "";
supabase.auth?.onAuthStateChange?.((_event, session) => { accessToken = session?.access_token ?? ""; });
const KEEPALIVE_LIMIT = 60_000; // browsers refuse larger keepalive bodies

/** Saves while the page is closing: a keepalive request finishes after the tab is gone, where an ordinary one is cancelled. */
export async function updateProjectOnLeave(id: string, patch: Parameters<typeof updateProject>[1]) {
  const body = JSON.stringify(patch);
  if (!accessToken || new Blob([body]).size > KEEPALIVE_LIMIT) return updateProject(id, patch);
  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/story_projects?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH", keepalive: true, body,
    headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", Prefer: "return=minimal" },
  });
  if (!response.ok) throw new Error("The project could not be saved.");
}

export async function deleteProject(id: string) {
  const { error } = await supabase.from("story_projects").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** What a page inside a project receives: the saved state it starts from, and a way to save its own slice of it. */
export type ProjectSlot = {
  id: string;
  state: Record<string, any>;
  caption_config: Record<string, any> | null;
  save: (slice: string, value: unknown, extra?: { caption_config?: unknown; progress?: string }) => void;
  checkpoint?: (slice: string, value: unknown, extra?: { caption_config?: unknown; progress?: string }) => Promise<void>;
};
