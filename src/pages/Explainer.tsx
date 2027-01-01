import { AuthContext } from "@/contexts/authState";
import { preferredPlatform } from "@/components/social/monetizationPreference";
import { platformId } from "../../supabase/functions/_shared/monetizationPlatforms";
import { useContext, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import FormatStudio from "@/components/explainer/FormatStudio";
import { formats, type ExplainerType } from "@/components/explainer/explainerTypes";
import ProjectNameGate from "@/components/projects/ProjectNameGate";
import ExplainerFormatPicker from "@/components/projects/ExplainerFormatPicker";
import { createProject } from "@/components/projects/storyProjects";

/** Explainer work always belongs to a named, saved project: without one the page asks for the name first. */
export default function Explainer() {
  const owner = useContext(AuthContext)?.user?.id;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [selection, setSelection] = useState<ExplainerType | null>(null);
  if (params.get("project")) return <FormatStudio />;
  const requested = params.get("format");
  const preset = requested && Object.prototype.hasOwnProperty.call(formats, requested) ? requested as ExplainerType : null;
  const format = preset ?? selection;
  return <ProjectNameGate kind="explainer video" initialTitle={(params.get("title") ?? "").trim()}
    fields={!preset && <ExplainerFormatPicker value={selection} onChange={setSelection} />} ready={!!format} onSubmit={async (title) => {
    if (!format) return;
    const monetizationPlatform = platformId(params.get("platform")) ?? preferredPlatform(owner);
    const project = await createProject({ title, category: "explainer", project_type: format,
      ...(monetizationPlatform ? {state:{form:{monetizationPlatform}}} : {}) });
    setSelection(null);
    const next = new URLSearchParams(params);
    next.delete("format"); next.delete("title"); next.delete("platform"); next.set("project", project.id);
    navigate(`/dashboard/explainer?${next}`, { replace: true });
  }} />;
}
