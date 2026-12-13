import { createContext } from "react";
import type { ProjectState } from "./ProjectContext";

// Keep identity outside the refreshed provider/hook module, as with authState.
export const ProjectContext = createContext<ProjectState | null>(null);