import { useEffect, useRef, useState } from "react";
import { updateProject } from "./storyProjects";

export type SaveStatus = "idle" | "saving" | "saved" | "error";
type Patch = Parameters<typeof updateProject>[1];

/** Saves a project's working state a moment after it changes, and once more when the page is left. */
export function useProjectAutosave(id: string | undefined, patch: Patch | null, delay = 900): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const serialized = id && patch ? JSON.stringify(patch) : "";
  const last = useRef(serialized);
  const pending = useRef<{ id: string; body: string } | null>(null);
  const write = useRef(async () => {
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    setStatus("saving");
    try { await updateProject(next.id, JSON.parse(next.body)); if (!pending.current) setStatus("saved"); }
    catch { setStatus("error"); }
  });
  useEffect(() => {
    // What was loaded is already saved; only a change is written.
    if (!id || !serialized || serialized === last.current) return;
    last.current = serialized;
    pending.current = { id, body: serialized };
    const timer = setTimeout(() => void write.current(), delay);
    return () => clearTimeout(timer);
  }, [id, serialized, delay]);
  useEffect(() => () => { void write.current(); }, []);
  return status;
}

export const saveStatusLabel: Record<SaveStatus, string> = { idle: "Saved to this project", saving: "Saving…", saved: "Saved to this project", error: "Could not save — check your connection" };
