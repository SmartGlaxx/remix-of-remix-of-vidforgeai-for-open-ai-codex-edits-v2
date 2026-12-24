import { useNavigate, useSearchParams } from "react-router-dom";
import FormatStudio from "@/components/explainer/FormatStudio";
import { formats } from "@/components/explainer/explainerTypes";
import ProjectNameGate from "@/components/projects/ProjectNameGate";
import { createProject, updateProject } from "@/components/projects/storyProjects";

/** Explainer work always belongs to a named, saved project: without one the page asks for the name first. */
export default function Explainer() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  if (params.get("project")) return <FormatStudio />;
  const format = params.get("format");
  return <ProjectNameGate kind="explainer video" initialTitle={(params.get("title") ?? "").trim()} onSubmit={async (title) => {
    const project = await createProject({ title, category: "explainer" });
    // A type picked before naming carries over; if it cannot be saved the project simply asks for it again.
    if (format && Object.prototype.hasOwnProperty.call(formats, format)) await updateProject(project.id, { project_type: format }).catch(() => undefined);
    const next = new URLSearchParams(params);
    next.delete("format"); next.delete("title"); next.set("project", project.id);
    navigate(`/dashboard/explainer?${next}`, { replace: true });
  }} />;
}
