import AdaptiveVideo from "@/components/common/VideoViewport";
import { useState } from "react";
import { NavLink, useNavigate, useSearchParams } from "react-router-dom";
import { Film, Check, X, RotateCcw, Clapperboard, Image as ImageIcon, Search, Music2, Activity, Minus, Plus } from "lucide-react";
import { Panel, Pill, Kv, EmptyState, pad2, clock } from "./WorkspaceUI";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { workspaceAccents, workspaceFonts, useWorkspaceAppearance } from "@/contexts/WorkspaceAppearance";
import { useTheme } from "next-themes";
import { useProject } from "@/contexts/ProjectContext";
import { activeTake, approveTake, rejectTake, sequenceSummary, takeCost } from "./studioClipUtils";
import StudioClipPlayer from "./StudioClipPlayer";
import AccountSecuritySettings from "./AccountSecuritySettings";
import SoundtrackStep from "./steps/SoundtrackStep";

export function MusicStudioPage() {
  return (
    <div>
      <div className="workspace-page-head">
        <div>
          <h2>Music</h2>
          <p>Generate and audition background music for this video. Place one track in Final cut when you’re ready.</p>
        </div>
        <Button asChild variant="outline"><NavLink to="/dashboard/final-cut">Open Final cut</NavLink></Button>
      </div>
      <SoundtrackStep studio />
    </div>
  );
}

export function StoryCanvasPage() {
  const { scriptSections, studioClips, visualScenes, setStudioDraft } = useProject();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const selected = Math.min(Math.max(0, Number(params.get("beat")) || 0), Math.max(0, scriptSections.length - 1));
  const zoom = Math.min(140, Math.max(60, Number(params.get("zoom")) || 100));
  const setParam = (key: string, value: number) => setParams((previous) => { const next = new URLSearchParams(previous); next.set(key, String(value)); return next; }, { replace: true });
  const art = (index: number) => studioClips[index]?.firstFrame || visualScenes[index]?.imageUrl;
  const openBeat = (index: number) => {
    const shot = studioClips[index];
    setStudioDraft((draft) => ({ ...draft, prompt: shot?.prompt || scriptSections[index]?.text || "", startFrame: shot?.firstFrame || visualScenes[index]?.imageUrl || "", endFrame: shot?.lastFrame || visualScenes[index + 1]?.imageUrl || "" }));
    navigate(`/dashboard/director${shot ? `?shot=${encodeURIComponent(shot.id)}` : ""}`);
  };
  const beat = scriptSections[selected];
  const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
  return <div><div className="workspace-page-head"><div><h2>Story Canvas</h2><p>The shape of the story before a frame is generated — the story moments in the order the audience will feel them.</p></div><Button asChild variant="outline"><NavLink to="/dashboard/script">Edit scenes</NavLink></Button></div>
    {beat ? <div className="ws-twocol">
      <Panel title="Story sequence" action={<div className="flex items-center gap-1"><Button variant="ghost" size="icon" className="size-8" aria-label="Zoom out" disabled={zoom <= 60} onClick={() => setParam("zoom", zoom - 10)}><Minus size={15} /></Button><span className="ws-mono">{zoom}%</span><Button variant="ghost" size="icon" className="size-8" aria-label="Zoom in" disabled={zoom >= 140} onClick={() => setParam("zoom", zoom + 10)}><Plus size={15} /></Button></div>}>
        <div className="node-field"><div className="node-row" style={{ zoom: `${zoom}%` }}>{scriptSections.map((scene, index) => <span key={index} className="contents">{index > 0 && <span className="node-link" aria-hidden />}
          <button type="button" className="story-node" aria-pressed={index === selected} onClick={() => setParam("beat", index)}><div className="frame-view">{art(index) ? <img src={art(index)} alt="" /> : <ImageIcon size={18} />}</div><strong>{scene.section || `Beat ${index + 1}`}</strong><p>{scene.text || "Plan the visual beat"}</p><span className="ws-mono text-muted-foreground">{clock(words(scene.text) / 140 * 60)}</span></button></span>)}</div></div>
      </Panel>
      <Panel title={beat.section || `Beat ${selected + 1}`} action={<span className="ws-mono text-muted-foreground">{pad2(selected + 1)}</span>}><div className="ws-pad ws-stack">
        <div className="frame-view" style={{ aspectRatio: "16/9" }}>{art(selected) ? <img src={art(selected)} alt={`${beat.section || "Beat"} frame`} /> : <span>No frame yet</span>}</div>
        <div className="ws-note">{beat.text || "No script yet."}</div>
        <div><Kv label="Shot">{studioClips[selected] ? `${studioClips[selected].takes.length} takes` : "Not directed"}</Kv><Kv label="Spoken length">{clock(words(beat.text) / 140 * 60)}</Kv></div>
        <div className="ws-actions"><Button asChild variant="outline"><NavLink to="/dashboard/script">Script</NavLink></Button><Button asChild variant="outline"><NavLink to={`/dashboard/storyboard?scene=${selected}`}>Storyboard</NavLink></Button></div>
        <Button onClick={() => openBeat(selected)}><Clapperboard size={15} />Open in Director</Button>
      </div></Panel>
    </div> : <div className="ws-panel"><EmptyState icon={<Film />} title="Your story starts with a script" action={<Button asChild><NavLink to="/dashboard/script">Open Script</NavLink></Button>}>Write your scenes to begin laying out the story beats.</EmptyState></div>}
  </div>;
}

export function ShotLabPage() {
  const { studioClips, setStudioClips, poolRate, studioBusy, sequenceBusy } = useProject();
  const [params] = useSearchParams();
  const [shotIndex, setShotIndex] = useState(() => Math.max(0, studioClips.findIndex((shot) => shot.id === params.get("shot"))));
  const [candidates, setCandidates] = useState<Record<string, number>>({});
  const shot = studioClips[shotIndex];
  const candidateIndex = shot ? candidates[shot.id] ?? shot.takes.length - 1 : 0;
  const candidate = shot?.takes[candidateIndex];
  const approved = shot && activeTake(shot)?.status === "passed" ? activeTake(shot) : undefined;
  const busy = studioBusy || sequenceBusy;
  return <div><div className="workspace-page-head"><div><h2>Shot Lab</h2><p>The take in the cut sits on the left; the candidate on the right. Approving swaps the candidate into Final cut. Rejected takes still count toward the film’s cost.</p></div><Button asChild variant="outline"><NavLink to={`/dashboard/director${shot ? `?shot=${encodeURIComponent(shot.id)}` : ""}`}><Clapperboard size={15} />Director</NavLink></Button></div>
    <div className="ws-twocol">
      <Panel title={shot ? `Shot ${pad2(shotIndex + 1)} comparison` : "Shot comparison"} action={<Pill tone={approved ? "ok" : "warn"}>{approved ? "In cut" : "Awaiting approval"}</Pill>}><div className="ws-pad"><div className="ws-compare">
        <div className="ws-stack"><span className="text-xs text-muted-foreground">Active cut{approved ? ` · Take ${pad2(shot.activeTakeIndex + 1)}` : ""}</span>{approved?.videoUrl ? <StudioClipPlayer videoUrl={approved.videoUrl} poster={shot.firstFrame} label="Approved take" saved={approved.saved} /> : <div className="draft-viewport"><div className="preview-placeholder"><Check className="mx-auto mb-3" size={30} /><h3>No approved take yet</h3><p>Approve a candidate to add this shot to Final cut.</p></div></div>}{approved && <p className="text-xs text-muted-foreground">{approved.tier === "primary" ? "LTX-2.5" : "LTX-2.3"} · Seed {approved.seed} · {shot.durationSeconds}s · {shot.resolution}</p>}</div>
        <div className="ws-stack"><span className="text-xs text-muted-foreground">Candidate{candidate ? ` · Take ${pad2(candidateIndex + 1)}` : ""} · {candidate?.rejected ? "Rejected" : candidate?.status.replace(/_/g, " ") || "No takes"}</span>{candidate?.videoUrl ? <StudioClipPlayer videoUrl={candidate.videoUrl} poster={shot.firstFrame} label="Candidate take" saved={candidate.saved} /> : <div className="draft-viewport"><div className="preview-placeholder"><Clapperboard className="mx-auto mb-3" size={30} /><h3>{candidate ? "This take failed" : "No candidate yet"}</h3><p>{candidate?.error || "Generate a take in Director to review it here."}</p></div></div>}</div>
      </div></div></Panel>
      <Panel title="Review"><div className="ws-pad ws-stack">
        {shot ? <label className="ws-field">Shot<select aria-label="Review shot" className="ws-select" value={shotIndex} onChange={(e) => setShotIndex(Number(e.target.value))}>{studioClips.map((s, i) => <option key={s.id} value={i}>Shot {pad2(i + 1)} · {s.takes.length} takes</option>)}</select></label> : <p className="text-xs text-muted-foreground">Add or select a shot in Director to compare its takes.</p>}
        {shot && <div className="flex flex-wrap gap-2">{shot.takes.map((take, i) => <Button key={i} size="sm" variant={i === candidateIndex ? "default" : "outline"} onClick={() => setCandidates((current) => ({ ...current, [shot.id]: i }))}>Take {i + 1}{take.status === "passed" ? " ✓" : ""}</Button>)}</div>}
        {candidate && <div><Kv label="Job"><span className="ws-mono break-all">{candidate.jobId ?? "—"}</span></Kv><Kv label="Seed">{candidate.seed}</Kv><Kv label="GPU time">{candidate.generationSeconds?.toFixed(1) ?? "—"}s</Kv><Kv label="Cost">${takeCost(candidate.generationSeconds, poolRate).toFixed(4)}</Kv></div>}
        <Button disabled={busy || !candidate?.videoUrl || candidate.status === "passed"} onClick={() => setStudioClips((current) => approveTake(current, shotIndex, candidateIndex))}><Check size={16} />Approve candidate</Button>
        <div className="ws-actions"><Button variant="outline" disabled={busy || !candidate?.videoUrl || candidate.status !== "needs_review"} onClick={() => setStudioClips((current) => rejectTake(current, shotIndex, candidateIndex))}><X size={16} />Reject</Button><Button asChild variant="outline"><NavLink to={`/dashboard/director${shot ? `?shot=${encodeURIComponent(shot.id)}` : ""}`}><RotateCcw size={16} />{shot ? "Retake" : "Open Director"}</NavLink></Button></div>
      </div></Panel>
    </div>
  </div>;
}

export function AssetsPage() {
  const { visualScenes, studioClips, soundtrackTracks, setStudioDraft, topic, selectedTitle } = useProject();
  const [params, setParams] = useSearchParams();
  const filter = ["Images", "Video", "Audio"].find((kind) => kind === params.get("type")) ?? "All";
  const search = params.get("q") ?? "";
  const setParam = (key: string, value: string) => setParams((previous) => { const next = new URLSearchParams(previous); if (value) next.set(key, value); else next.delete(key); return next; }, { replace: true });
  const navigate = useNavigate();
  const openShot = (shotIndex: number, image?: string, prompt?: string) => {
    const shot = studioClips[shotIndex];
    setStudioDraft((draft) => ({ ...draft, startFrame: shot?.firstFrame || image || draft.startFrame, endFrame: shot?.lastFrame || draft.endFrame, prompt: shot?.prompt || prompt || draft.prompt }));
    navigate(`/dashboard/director${shot ? `?shot=${encodeURIComponent(shot.id)}` : ""}`);
  };
  const assets = [
    ...visualScenes.map((scene, index) => ({ id: scene.id, title: scene.section || `Frame ${index + 1}`, url: scene.imageUrl!, kind: "Images", prompt: scene.prompt, shot: index })).filter((asset) => asset.url),
    ...studioClips.flatMap((shot, shotIndex) => shot.takes.filter((take) => take.videoUrl).map((take, takeIndex) => ({ id: `${shot.id}-${takeIndex}`, title: `Shot ${shotIndex + 1} · Take ${takeIndex + 1}`, url: take.videoUrl!, kind: "Video", prompt: shot.prompt, shot: shotIndex }))),
    ...soundtrackTracks.filter((track) => track.status === "done" && track.url).map((track) => ({ id: track.id, title: track.segment, url: track.url!, kind: "Audio", prompt: undefined as string | undefined, shot: -1 })),
  ];
  const list = assets.filter((asset) => (filter === "All" || asset.kind === filter) && asset.title.toLowerCase().includes(search.toLowerCase()));
  const selected = assets.find((asset) => asset.id === params.get("asset")) ?? list[0];
  const preview = (asset: typeof assets[number], controls = false) => asset.kind === "Images" ? <img src={asset.url} alt={controls ? asset.title : ""} loading="lazy" /> : asset.kind === "Video" ? controls ? <AdaptiveVideo src={asset.url} controls preload="metadata" aria-label={asset.title} /> : <video src={asset.url} muted={!controls} controls={controls} preload="metadata" aria-label={controls ? asset.title : undefined} /> : <Music2 size={20} />;
  return <div><div className="workspace-page-head"><div><h2>Assets</h2><p>{topic || selectedTitle || "Untitled project"} — saved frames, generated clips and music.</p></div><Button asChild variant="outline"><NavLink to="/dashboard/storyboard"><Plus size={15} />Add frames</NavLink></Button></div>
    <div className="ws-twocol">
      <Panel title="Video assets" action={<span className="ws-mono text-muted-foreground">{list.length}</span>}>
        <div className="ws-pad ws-tools"><label className="ws-search"><Search size={15} /><span className="sr-only">Search assets</span><input type="search" placeholder="Search assets" value={search} onChange={(e) => setParam("q", e.target.value)} /></label>
          <select className="ws-select" aria-label="Asset type" value={filter} onChange={(e) => setParam("type", e.target.value === "All" ? "" : e.target.value)}>{["All", "Images", "Video", "Audio"].map((kind) => <option key={kind}>{kind}</option>)}</select></div>
        {list.length ? <div className="ws-pad asset-grid" style={{ paddingTop: 0 }}>{list.map((asset) => <button key={asset.id} type="button" className="asset-card" aria-pressed={asset.id === selected?.id} onClick={() => setParam("asset", asset.id)}><div className="frame-view">{preview(asset)}</div><strong>{asset.title}</strong><span>{asset.kind}</span></button>)}</div>
          : assets.length ? <EmptyState icon={<Search />} title="No matching assets">Try a different type or search.</EmptyState>
          : <EmptyState icon={<ImageIcon />} title="Your assets will appear here">Create storyboard frames or generate shots to start your library.</EmptyState>}
      </Panel>
      <Panel title={selected?.title ?? "Asset preview"}>{selected ? <div className="ws-pad ws-stack">
        {selected.kind === "Audio" ? <audio controls src={selected.url} className="w-full" aria-label={`Play ${selected.title}`} /> : <div className="frame-view" style={{ aspectRatio: "16/9" }}>{preview(selected, true)}</div>}
        <div><Kv label="Type">{selected.kind}</Kv>{selected.shot >= 0 && <Kv label="Shot">{pad2(selected.shot + 1)}</Kv>}</div>
        {selected.kind === "Audio" ? <Button asChild variant="outline"><NavLink to="/dashboard/final-cut">Use in Final cut</NavLink></Button> : <Button variant="outline" onClick={() => openShot(selected.shot, selected.kind === "Images" ? selected.url : undefined, selected.prompt)}><Clapperboard size={15} />Open shot in Director</Button>}
      </div> : <EmptyState title="No preview">Select an asset.</EmptyState>}</Panel>
    </div>
  </div>;
}

export function ProductionPage() {
  const { studioClips, studioSequence, poolRate, setPoolRate } = useProject();
  const summary = sequenceSummary(studioClips, poolRate);
  const jobs = studioClips.flatMap((shot, shotIndex) => shot.takes.map((take, takeIndex) => ({ key: `${shot.id}-${takeIndex}`, name: `Shot ${shotIndex + 1} · Take ${takeIndex + 1}`, id: take.jobId, state: take.status, engine: take.tier === "primary" ? "LTX-2.5" : "LTX-2.3", seconds: take.generationSeconds ?? 0, cost: takeCost(take.generationSeconds, poolRate) })));
  if (studioSequence?.jobId) jobs.push({ key: studioSequence.jobId, name: "Final cut stitch", id: studioSequence.jobId, state: "passed", engine: "Stitch", seconds: 0, cost: 0 });
  const tone = (state: string) => state === "passed" ? "ok" as const : state === "failed" ? "warn" as const : "iris" as const;
  return <div><div className="workspace-page-head"><div><h2>Production</h2><p>Generation and exports for this video, and what each run cost — rejected and failed takes included.</p></div></div>
    <div className="ws-twocol">
      <Panel title="Job queue" action={<span className="ws-mono text-muted-foreground">{jobs.length}</span>}>{jobs.length ? <div className="overflow-x-auto"><table className="job-table"><thead><tr><th>Job</th><th>Route</th><th>Status</th><th className="text-right">GPU sec</th><th className="text-right">Cost</th></tr></thead><tbody>{jobs.map((job) => <tr key={job.key}><td>{job.name}<div className="ws-mono max-w-56 truncate text-muted-foreground">{job.id || "—"}</div></td><td className="ws-mono">{job.engine}</td><td><Pill tone={tone(job.state)}>{job.state.replace(/_/g, " ")}</Pill></td><td className="ws-mono text-right">{job.seconds.toFixed(1)}</td><td className="ws-mono text-right">${job.cost.toFixed(4)}</td></tr>)}</tbody></table></div> : <EmptyState icon={<Activity />} title="No production jobs">New takes and exports will appear here.</EmptyState>}</Panel>
      <div className="ws-stack">
        <Panel title="Cost"><div className="ws-pad ws-stack"><div><Kv label="Jobs">{jobs.length}</Kv><Kv label="GPU seconds">{jobs.reduce((s, j) => s + j.seconds, 0).toFixed(1)}</Kv><Kv label="Estimated cost">${summary.total.toFixed(4)}</Kv><Kv label="Primary route">LTX-2.5</Kv><Kv label="Failover">LTX-2.3</Kv></div>
          <label className="ws-field">GPU pool rate ($/hour)<Input aria-label="GPU pool rate" type="number" min={0} step={0.01} value={poolRate} onChange={(e) => setPoolRate(Math.max(0, Number(e.target.value) || 0))} /></label></div></Panel>
        <Panel title="GPU seconds by shot"><div className="ws-pad">{studioClips.map((shot, index) => { const seconds = shot.takes.reduce((sum, take) => sum + (take.generationSeconds ?? 0), 0); const max = Math.max(1, ...studioClips.map((s) => s.takes.reduce((sum, take) => sum + (take.generationSeconds ?? 0), 0))); return <div className="gpu-bar" key={shot.id} style={{ gridTemplateColumns: "56px minmax(0,1fr) 48px", marginTop: index ? 12 : 0 }}><span>Shot {pad2(index + 1)}</span><div><i style={{ width: `${seconds / max * 100}%` }} /></div><span className="ws-mono">{seconds.toFixed(1)}s</span></div>; })}{!studioClips.length && <p className="text-xs text-muted-foreground">Render a shot to see GPU usage here.</p>}</div></Panel>
      </div>
    </div>
  </div>;
}

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { accent, setAccent, fontFamily, setFontFamily } = useWorkspaceAppearance();
  const { poolRate, setPoolRate } = useProject();
  return <div><div className="workspace-page-head"><div><h2>Settings</h2><p>Manage your sign-in methods, appearance and workspace preferences.</p></div></div>
    <div className="ws-twocol">
      <div className="ws-stack">
        <AccountSecuritySettings />
        <Panel title="Generation"><div className="ws-pad ws-stack"><div><Kv label="Primary engine">LTX-2.5</Kv><Kv label="Automatic failover">LTX-2.3</Kv></div>
          <label className="ws-field">Pool rate ($/hour)<Input aria-label="Pool rate" type="number" min={0} step={0.01} value={poolRate} onChange={(e) => setPoolRate(Math.max(0, Number(e.target.value) || 0))} /></label>
          <p className="text-xs text-muted-foreground">Preferences are saved automatically on this device.</p></div></Panel>
      </div>
      <Panel title="Appearance"><div className="ws-pad ws-stack">
        <span className="text-xs text-muted-foreground">Theme</span>
        <div className="ws-actions">{["dark", "light", "system"].map((mode) => <Button key={mode} size="sm" variant={theme === mode ? "default" : "outline"} onClick={() => setTheme(mode)}>{mode === "system" ? "Device" : mode === "dark" ? "Dark" : "Light"}</Button>)}</div>
        <span className="text-xs text-muted-foreground">Accent colour</span>
        <div className="ws-stack" style={{ gap: 4 }}>{workspaceAccents.map((item) => <button key={item.id} type="button" className="outline-entry" aria-pressed={accent === item.id} aria-label={`${item.name} ${item.description}`} onClick={() => setAccent(item.id)}><i className="size-4 shrink-0 rounded-full" style={{ background: item.color }} /><span className="grow">{item.name}</span><span className="ws-mono">{item.description}</span></button>)}</div>
        <fieldset className="grid gap-1">
          <legend className="mb-2 text-xs text-muted-foreground">Font family</legend>
          {workspaceFonts.map(item => <button key={item.id} type="button" className="outline-entry flex-wrap"
            data-font-family={item.id} aria-pressed={fontFamily === item.id} aria-label={item.name}
            onClick={() => setFontFamily(item.id)}>
            <span className="workspace-font-preview mr-auto font-medium">{item.name}</span>
            <span className="text-xs text-muted-foreground">{item.description}</span>
          </button>)}
        </fieldset>
        <Kv label="Video working state">Saved as you work</Kv>
      </div></Panel>
    </div>
  </div>;
}

