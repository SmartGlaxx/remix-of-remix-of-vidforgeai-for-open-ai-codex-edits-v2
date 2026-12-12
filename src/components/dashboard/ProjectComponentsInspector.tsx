import { useState } from "react";
import { ArrowRight, Film, Images, Music2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useProject, type SoundtrackTrack } from "@/contexts/ProjectContext";
import ProjectAudioCard from "./ProjectAudioCard";
import StudioClipPlayer from "./StudioClipPlayer";
import { activeTake, sequenceSummary } from "./studioClipUtils";

const filters = [
  { id: "all", label: "All Components" },
  { id: "video", label: "Video Clips" },
  { id: "images", label: "Images & Storyboard" },
  { id: "audio", label: "Soundtracks" },
];

type ImageAsset = { url: string; titles: string[]; usages: string[]; prompt?: string; direction?: string };

function ImagePreview({ url, titles, usages, prompt, direction }: ImageAsset) {
  const title = titles[0];
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="group min-w-0 overflow-hidden rounded-xl border border-border bg-background/40 text-left hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <img src={url} alt="" loading="lazy" className="aspect-video w-full bg-muted object-contain" />
          <div className="space-y-2 p-3">
            <p className="truncate text-sm font-semibold">{title}</p>
            <div className="flex flex-wrap gap-1.5">
              {usages.map((usage) => <Badge key={usage} variant="secondary">{usage}</Badge>)}
            </div>
          </div>
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-5xl overflow-y-auto rounded-xl">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{usages.join(" · ")}{titles.length > 1 && ` · Also used as: ${titles.slice(1).join(", ")}`}</DialogDescription>
        <img src={url} alt={title} className="mx-auto max-h-[62vh] w-full rounded-lg bg-muted object-contain" />
        {(prompt || direction) && <div>
          <h4 className="text-sm font-semibold">{prompt ? "Image prompt" : "Shot direction"}</h4>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{prompt || direction}</p>
        </div>}
      </DialogContent>
    </Dialog>
  );
}

function includeExportTrack(tracks: SoundtrackTrack[], exported?: SoundtrackTrack) {
  if (!exported || tracks.some((track) => track.id === exported.id)) return tracks;
  return [...tracks, exported];
}

export default function ProjectComponentsInspector({ title }: { title: string }) {
  const {
    studioClips, visualScenes, soundtrackTracks, voiceoverTracks, sequenceSoundtrack, sequenceVoiceover,
    studioDraft, studioSequence, studioBusy, sequenceBusy, poolRate,
  } = useProject();
  const [filter, setFilter] = useState("all");
  const { total, approvedShots } = sequenceSummary(studioClips, poolRate);
  const plannedRuntime = studioClips.reduce((seconds, shot) => seconds + shot.durationSeconds, 0);
  const runtime = studioSequence?.durationSeconds ?? plannedRuntime;
  const status = sequenceBusy ? "Exporting"
    : studioBusy ? "Generating shots"
    : studioSequence ? "Export ready"
    : approvedShots > 0 && approvedShots === studioClips.length ? "Shots approved"
    : studioClips.length ? "Reviewing takes"
    : visualScenes.length ? "Storyboarding" : "Draft";

  const assets = new Map<string, ImageAsset>();
  const addImage = (url: string | null | undefined, title: string, usage: string, details: { prompt?: string; direction?: string } = {}) => {
    if (!url) return;
    const asset = assets.get(url);
    if (!asset) {
      assets.set(url, { url, titles: [title], usages: [usage], ...details });
      return;
    }
    if (!asset.usages.includes(usage)) asset.usages.push(usage);
    if (!asset.titles.includes(title)) asset.titles.push(title);
    asset.prompt ||= details.prompt;
    asset.direction ||= details.direction;
  };
  visualScenes.forEach((scene, index) => {
    addImage(scene.imageUrl, scene.section || `Storyboard frame ${index + 1}`, "Storyboard still", {
      prompt: scene.imagePrompt || scene.prompt || scene.conceptualPrompt,
    });
  });
  studioClips.forEach((shot, index) => {
    const number = index + 1;
    const direction = { direction: shot.prompt };
    addImage(shot.firstFrame, `Shot ${number} opening frame`, "Animation keyframe", direction);
    addImage(shot.lastFrame, `Shot ${number} ending frame`, "Animation keyframe", direction);
    const takeFrame = activeTake(shot)?.lastFrame;
    if (takeFrame !== shot.lastFrame) addImage(takeFrame, `Shot ${number} active take ending`, "Animation keyframe", direction);
  });
  if (!studioClips.some((shot) => shot.firstFrame === studioDraft.startFrame)) {
    addImage(studioDraft.startFrame, "Director draft opening reference", "Shot reference", { direction: studioDraft.prompt });
  }
  if (!studioClips.some((shot) => shot.lastFrame === studioDraft.endFrame)) {
    addImage(studioDraft.endFrame, "Director draft ending reference", "Shot reference", { direction: studioDraft.prompt });
  }

  const music = includeExportTrack(soundtrackTracks, studioSequence?.soundtrack);
  const voices = includeExportTrack(voiceoverTracks, studioSequence?.voiceover);

  return (
    <section className="workspace-card space-y-6" aria-labelledby="project-components-heading">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 id="project-components-heading" className="text-xl font-semibold">Project Components Breakdown</h3>
          <p className="mt-1 break-words text-sm text-muted-foreground">{title}</p>
        </div>
        <Badge variant="secondary">{status}</Badge>
      </header>
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-border p-3">
          <dt className="text-xs text-muted-foreground">{studioSequence?.durationSeconds == null ? "Planned runtime" : "Last export runtime"}</dt>
          <dd className="mt-1 font-semibold tabular-nums">{runtime}s</dd>
        </div>
        <div className="rounded-xl border border-border p-3">
          <dt className="text-xs text-muted-foreground">Estimated GPU render cost</dt>
          <dd className="mt-1 font-semibold tabular-nums">${total.toFixed(4)}</dd>
        </div>
      </dl>

      <Tabs value={filter} onValueChange={setFilter} className="min-w-0">
        <TabsList aria-label="Project components" className="mb-3 flex h-auto w-full flex-wrap justify-start gap-1">
          {filters.map(({ id, label }) => <TabsTrigger key={id} value={id} className="text-xs sm:text-sm">{label}</TabsTrigger>)}
        </TabsList>
        <TabsContent value={filter} className="space-y-7">
          {(filter === "all" || filter === "video") && (
            <section className="space-y-3" aria-label="Video clips">
              <h4 className="flex items-center gap-2 font-semibold"><Film className="h-4 w-4 text-primary" /> Video clips</h4>
              {studioClips.length ? (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {studioClips.map((shot, index) => {
                    const take = activeTake(shot);
                    const playable = take && !take.rejected && take.status !== "failed" && take.videoUrl;
                    return (
                      <article key={shot.id} className="min-w-0 space-y-3 rounded-xl border border-border bg-background/40 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h5 className="text-sm font-semibold">Shot {index + 1}</h5>
                          <Badge variant="secondary">{shot.durationSeconds}s</Badge>
                        </div>
                        <p className="break-words text-sm">{shot.dialogue?.trim() || shot.prompt}</p>
                        <p className="text-xs text-muted-foreground">
                          {playable ? `Take ${shot.activeTakeIndex + 1}/${shot.takes.length} · ${take.tier === "primary" ? "LTX-2.5" : "LTX-2.3"}`
                            : `${shot.takes.length} ${shot.takes.length === 1 ? "take" : "takes"} · No active clip`}
                        </p>
                        {playable ? (
                          <StudioClipPlayer videoUrl={playable} poster={shot.firstFrame} shot={index + 1} take={shot.activeTakeIndex + 1} saved={take.saved} />
                        ) : shot.firstFrame && <img src={shot.firstFrame} alt={`Shot ${index + 1} opening frame`} loading="lazy" className="aspect-video w-full rounded-lg bg-muted object-contain" />}
                        <Button asChild variant="outline" size="sm">
                          <Link to={`/dashboard/shot-lab?shot=${encodeURIComponent(shot.id)}`}>Open in Shot Lab <ArrowRight className="h-4 w-4" /></Link>
                        </Button>
                      </article>
                    );
                  })}
                </div>
              ) : <Button asChild variant="outline"><Link to="/dashboard/director">Generate shots in Director <ArrowRight className="h-4 w-4" /></Link></Button>}
            </section>
          )}

          {(filter === "all" || filter === "images") && (
            <section className="space-y-3" aria-label="Images and storyboard">
              <h4 className="flex items-center gap-2 font-semibold"><Images className="h-4 w-4 text-primary" /> Images &amp; Storyboard</h4>
              {assets.size ? (
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                  {Array.from(assets.values(), (asset) => <ImagePreview key={asset.url} {...asset} />)}
                </div>
              ) : <p className="text-sm text-muted-foreground">Storyboard stills and shot frames will appear here as you add them.</p>}
            </section>
          )}

          {(filter === "all" || filter === "audio") && (
            <section className="space-y-3" aria-label="Soundtracks and voiceovers">
              <h4 className="flex items-center gap-2 font-semibold"><Music2 className="h-4 w-4 text-primary" /> Soundtracks &amp; Voiceovers</h4>
              {!!(music.length || voices.length) && (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {music.map((track) => (
                    <ProjectAudioCard key={track.id} track={track} kind="Soundtrack"
                      selected={track.id === sequenceSoundtrack} exported={track.id === studioSequence?.soundtrack?.id} />
                  ))}
                  {voices.map((track) => (
                    <ProjectAudioCard key={track.id} track={track} kind="Voiceover"
                      selected={track.id === sequenceVoiceover} exported={track.id === studioSequence?.voiceover?.id} />
                  ))}
                </div>
              )}
              {!soundtrackTracks.some((track) => track.status === "done" && track.url) && (
                <Button asChild variant="outline"><Link to="/dashboard/music">Generate music for this project <ArrowRight className="h-4 w-4" /></Link></Button>
              )}
            </section>
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}
