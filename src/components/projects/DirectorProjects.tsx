import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ProjectProvider, PROJECT_STORAGE_KEY } from "@/contexts/ProjectContext";
import { updateProject, updateProjectOnLeave } from "./storyProjects";
import { registerSaveFlusher, type SaveStatus } from "./useProjectAutosave";

const ACTIVE_KEY = "vidforge_active_director_project";
type Opened = { id: string; title: string; state: Record<string, any> };
type Value = { activeId: string | null; status: SaveStatus; open: (project: Opened) => void; adopt: (id: string) => void; close: (id: string) => void; checkpoint:(id:string,patch:Record<string,unknown>)=>Promise<void> };
const Ctx = createContext<Value | null>(null);

export function directorProgress(state: Record<string, any>) {
  const shots = state?.studioClips?.length ?? 0, frames = (state?.visualScenes ?? []).filter((s: any) => s?.imageUrl).length;
  return shots ? `${shots} shots directed` : frames ? `${frames} storyboard frames` : state?.scriptSections?.length ? "Script in draft" : "Not started";
}
export function readDeviceFilm(): Record<string, any> {
  try { return JSON.parse(window.localStorage.getItem(PROJECT_STORAGE_KEY) || "{}"); } catch { return {}; }
}
export const hasFilmContent = (state: Record<string, any>) =>
  !!(state?.topic || state?.selectedTitle || state?.scriptSections?.length || state?.visualScenes?.length || state?.studioClips?.length);

/** One Director film is open at a time: its working state lives in ProjectProvider and is saved to its project. */
export function DirectorProjects({ children }: { children: ReactNode }) {
  const [activeId, setActiveId] = useState<string | null>(() => { try { return window.localStorage.getItem(ACTIVE_KEY); } catch { return null; } });
  const [mount, setMount] = useState(0);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const active = useRef(activeId); active.current = activeId;
  const pending = useRef<{ id: string; state: Record<string, any> } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const writing = useRef(Promise.resolve());
  const flush = useCallback(async (leaving = false) => {
    clearTimeout(timer.current);
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    setStatus("saving");
    const write = writing.current.then(async()=>{
      try { await (leaving ? updateProjectOnLeave : updateProject)(next.id, { state: next.state, progress: directorProgress(next.state) });
        if (!pending.current && active.current === next.id) setStatus("saved");
      } catch { if (active.current === next.id) setStatus("error"); }
    });
    writing.current = write;
    await write;
  }, []);
  useEffect(() => registerSaveFlusher((leaving) => flush(leaving)), [flush]);
  const persist = useCallback((state: Record<string, any>) => {
    if (!active.current) return;
    pending.current = { id: active.current, state };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 1200);
  }, [flush]);
  const checkpoint = useCallback(async (id:string,patch:Record<string,unknown>)=>{
    if (id !== active.current) return;
    const current = pending.current?.id === id ? pending.current.state : readDeviceFilm();
    const state = {...current,...patch};
    try { window.localStorage.setItem(PROJECT_STORAGE_KEY,JSON.stringify(state)); } catch { /* device storage may be full */ }
    pending.current = {id,state};
    await flush(true);
  },[flush]);
  const setActive = (id: string | null) => {
    try { id ? window.localStorage.setItem(ACTIVE_KEY, id) : window.localStorage.removeItem(ACTIVE_KEY); } catch { /* private mode */ }
    active.current = id; setActiveId(id);
  };
  const open = useCallback((project: Opened) => {
    void flush();
    const state = hasFilmContent(project.state) ? project.state : { topic: project.title, selectedTitle: project.title };
    try { window.localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
    setActive(project.id); setStatus("idle");
    setMount((n) => n + 1); // reload the workspace from the opened project
  }, [flush]);
  const adopt = useCallback((id: string) => setActive(id), []);
  const close = useCallback((id: string) => {
    if (active.current !== id) return;
    pending.current = null; clearTimeout(timer.current);
    try { window.localStorage.removeItem(PROJECT_STORAGE_KEY); } catch { /* private mode */ }
    setActive(null); setMount((n) => n + 1);
  }, []);
  return <Ctx.Provider value={{ activeId, status, open, adopt, close, checkpoint }}><ProjectProvider key={mount} onPersist={persist}>{children}</ProjectProvider></Ctx.Provider>;
}

export function useDirectorProjects() {
  const value = useContext(Ctx);
  if (!value) throw new Error("useDirectorProjects must be used within DirectorProjects");
  return value;
}
