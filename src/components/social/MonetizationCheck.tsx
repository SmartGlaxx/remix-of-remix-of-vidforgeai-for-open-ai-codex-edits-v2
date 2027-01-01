import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fetchProject, listProjects } from "@/components/projects/storyProjects";
import { supabase } from "@/integrations/supabase/client";
import { aspectRatios, localMonetizationCheck, platformId, platformIds, platformRules, platformRulesReviewed,
  type MonetizationAspect, type MonetizationPlatform, type PolicyCheck } from "../../../supabase/functions/_shared/monetizationPlatforms";
import { createVideoFromTitle } from "./monetizationPreference";

type DeepReport = {
  status: "ready" | "caution" | "at_risk"; checks: PolicyCheck[];
  flags: { phrase: string; explanation: string; rewrite: string }[]; titles: string[];
};
const statuses = { pass: "Pass", caution: "Caution", at_risk: "Needs attention", ready: "Ready for review" };
const field = "min-w-0 w-full rounded-md border border-input bg-background px-2 py-2";

export function MonetizationPlatformSelect({ value, onChange, optional, disabled }: {
  value?: MonetizationPlatform; onChange: (value?: MonetizationPlatform) => void; optional?: boolean; disabled?: boolean;
}) {
  return <label className="grid gap-1 text-sm">Target platform
    <select className={field} value={value ?? ""} disabled={disabled} onChange={e => onChange(platformId(e.target.value))}>
      {optional && <option value="">No platform selected</option>}
      {platformIds.map(id => <option key={id} value={id}>{platformRules[id].name}</option>)}
    </select>
  </label>;
}

export function MonetizationReminder({ value, onChange, disabled }: {
  value?: MonetizationPlatform; onChange: (value?: MonetizationPlatform) => void; disabled?: boolean;
}) {
  return <div className="space-y-1"><MonetizationPlatformSelect value={value} onChange={onChange} optional disabled={disabled} />
    {value && <Link className="text-xs text-primary underline" to={`/dashboard/social-readiness?tab=monetization&platform=${value}`}>Review active monetization guidance</Link>}
  </div>;
}

export default function MonetizationCheck({ defaultPlatform, preference, onPreference, owner }: {
  owner?: string; defaultPlatform?: MonetizationPlatform; preference?: MonetizationPlatform; onPreference: (value?: MonetizationPlatform) => void;
}) {
  const [platform, setPlatform] = useState(defaultPlatform ?? preference ?? "youtube");
  const [title, setTitle] = useState("");
  const [script, setScript] = useState("");
  const [duration, setDuration] = useState("");
  const [aspect, setAspect] = useState<MonetizationAspect>();
  const [synthetic, setSynthetic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingProject, setLoadingProject] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<{ key: string; value: DeepReport }>();
  const projects = useQuery({ queryKey: ["monetization-projects", owner], queryFn: () => listProjects(100), retry: false });
  const exports = useQuery({
    queryKey: ["monetization-videos", owner], enabled: !!owner, retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from("explainer_exports").select("id,topic").eq("owner_id", owner!).eq("state", "done").order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
  const input = { title: title.trim(), script: script.trim(), duration: duration ? Number(duration) : undefined, aspect, synthetic };
  const fingerprint = JSON.stringify([platform, input]);
  const currentReport = report?.key === fingerprint ? report.value : undefined;
  const rules = platformRules[platform];

  async function selectProject(selection: string) {
    const [kind, id] = selection.split(":");
    if (!id) return;
    setLoadingProject(true); setError("");
    try {
      if (kind === "video" && owner) {
        const { data, error } = await supabase.from("explainer_exports").select("topic,prompt,seconds,scenes")
          .eq("owner_id", owner).eq("id", id).eq("state", "done").single();
        if (error || !data) throw new Error();
        const lines = Array.isArray(data.scenes) ? data.scenes.flatMap(scene => scene && typeof scene === "object" && "line" in scene && typeof scene.line === "string" ? [scene.line] : []) : [];
        setTitle(data.topic.slice(0, 250)); setScript((lines.join("\n\n") || data.prompt || "").slice(0, 30000));
        setDuration(String(data.seconds)); setAspect(undefined); return;
      }
      const project = await fetchProject(id);
      if (!project) throw new Error();
      const form = project.state?.form ?? {};
      const manuscript = form.manuscript;
      const story = manuscript?.story;
      const joined = (items: unknown, key: string) => Array.isArray(items) ? items.map(item => typeof item?.[key] === "string" ? item[key] : "").filter(Boolean).join("\n\n") : "";
      const character = project.state?.story || project.state?.stickStory || project.state?.storyFrames;
      const content = character?.narration || story?.narration || joined(story?.chapters, "text") || joined(manuscript?.scenes, "line") || joined(project.state?.scriptSections, "text") || form.prompt || project.state?.topic || "";
      setTitle((form.topic || project.title).slice(0, 250));
      setScript(String(content).slice(0, 30000));
      setDuration(typeof form.seconds === "number" ? String(form.seconds) : character?.targetMode === "seconds" ? String(character.targetValue) : "");
      setAspect(aspectRatios.find(ratio => ratio === project.state?.visualAspectRatio));
    } catch { setError("Saved project or video could not be loaded. You can paste your text instead."); }
    finally { setLoadingProject(false); }
  }

  async function deepCheck() {
    if (busy || !input.title) return;
    setBusy(true); setError(""); setReport(undefined);
    try {
      const { data, error } = await supabase.functions.invoke("social-intelligence", { body: { action: "monetization_check", platform, ...input } });
      if (error || !data || data.error || !Array.isArray(data.checks) || !Array.isArray(data.flags) || !Array.isArray(data.titles)) throw new Error();
      setReport({ key: fingerprint, value: data });
    } catch { setError("The deeper review is unavailable. The local checklist is still available and you can continue creating your video."); }
    finally { setBusy(false); }
  }

  return <section className="workspace-card space-y-4" aria-label="Monetization Check">
    <div className="grid gap-3 sm:grid-cols-2">
      <MonetizationPlatformSelect value={platform} onChange={value => {
        if (!value) return;
        setPlatform(value); setError("");
        if (preference === platform) onPreference(value);
      }} />
      <label className="grid gap-1 text-sm">Load saved project or video
        <select className={field} disabled={loadingProject || (projects.isPending && (!owner || exports.isPending))} defaultValue="" onChange={e => {
          const id = e.currentTarget.value; e.currentTarget.value = ""; void selectProject(id);
        }}>
          <option value="">{loadingProject ? "Loading…" : "Choose a project or video"}</option>
          {projects.data?.projects.length ? <optgroup label="Projects">{projects.data.projects.map(project => <option key={project.id} value={`project:${project.id}`}>{project.title}</option>)}</optgroup> : null}
          {exports.data?.length ? <optgroup label="Finished videos">{exports.data.map(video => <option key={video.id} value={`video:${video.id}`}>{video.topic}</option>)}</optgroup> : null}
        </select>
      </label>
      <label className="grid gap-1 text-sm sm:col-span-2">Title<Input value={title} maxLength={250} onChange={e => setTitle(e.target.value)}/></label>
      <label className="grid gap-1 text-sm sm:col-span-2">Topic / Script / Outline<Textarea value={script} maxLength={30000} onChange={e => setScript(e.target.value)}/></label>
      <label className="grid gap-1 text-sm">Planned duration (seconds)<Input type="number" min="1" value={duration} onChange={e => setDuration(e.target.value)}/></label>
      <label className="grid gap-1 text-sm">Aspect ratio<select className={field} value={aspect ?? ""} onChange={e => setAspect(aspectRatios.find(ratio => ratio === e.target.value))}>
        <option value="">Choose an aspect ratio</option>{aspectRatios.map(ratio => <option key={ratio}>{ratio}</option>)}
      </select></label>
    </div>
    {(projects.error || exports.error) && <p role="status" className="text-sm text-muted-foreground">Saved projects are unavailable. You can still paste your text.</p>}
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={synthetic} onChange={e => setSynthetic(e.target.checked)} />Includes realistic synthetic or altered material</label>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={preference === platform} onChange={e => onPreference(e.target.checked ? platform : undefined)} />Use this platform’s rules for new titles &amp; videos</label>
    {preference && preference !== platform && <p className="text-xs text-muted-foreground">New projects currently default to {platformRules[preference].name}.</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" disabled={busy || !input.title} onClick={() => void deepCheck()}>{busy ? "Reviewing…" : "Run deeper review"}</Button>
      {input.title && <Button asChild variant="outline"><Link to={createVideoFromTitle(input.title, platform)}>Make a video for this platform</Link></Button>}
    </div>
    <p className="text-xs text-muted-foreground">Policy sources reviewed {platformRulesReviewed}. Rules and program availability can change. Confirm your account and final upload eligibility on the platform.</p>
    <ul className="flex flex-wrap gap-3 text-xs">{rules.sources.map((source, i) => <li key={source}><a className="underline" href={source} target="_blank" rel="noreferrer">Official policy {i + 1}</a></li>)}</ul>
    <CheckList checks={localMonetizationCheck(platform, input)} />
    {error && <p role="status" className="text-sm text-muted-foreground">{error}</p>}
    {currentReport && <section className="space-y-3" aria-label="Deeper monetization review">
      <h3 className="font-medium">Deeper review · {statuses[currentReport.status]}</h3>
      <CheckList checks={currentReport.checks} />
      {currentReport.flags.map((flag, i) => <p key={i} className="text-sm"><strong>“{flag.phrase}”</strong> {flag.explanation} Suggested rewrite: {flag.rewrite}</p>)}
      {currentReport.titles.map((idea, i) => <div key={i} className="flex flex-wrap items-center gap-2 text-sm">{idea}<Button type="button" size="sm" variant="outline" onClick={() => setTitle(idea)}>Use this title</Button></div>)}
    </section>}
  </section>;
}

function CheckList({ checks }: { checks: PolicyCheck[] }) {
  return <ul className="space-y-2">{checks.map((check, i) => <li key={i} className="rounded-md border border-border p-2 text-sm">
    <strong>{check.criterion} · {statuses[check.status]}</strong><p>{check.reason}</p>
    {check.fix && <p className="text-muted-foreground">{check.fix}</p>}
  </li>)}</ul>;
}
