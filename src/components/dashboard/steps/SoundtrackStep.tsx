import { useEffect, useId, useMemo, useState } from "react";
import { Music, Sparkles, Loader2, Plus, Trash2, Library, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import ProjectAudioCard, { audioFormat } from "../ProjectAudioCard";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { useProject, useDraftField, type SoundtrackTrack } from "@/contexts/ProjectContext";

const genres = [
  { label: "Cinematic", emoji: "🎬", directive: "cinematic orchestral score, sweeping strings, epic brass swells, film-trailer style" },
  { label: "Electronic", emoji: "⚡", directive: "modern electronic production, synth pads, punchy drum machine, driving bassline" },
  { label: "Orchestral", emoji: "🎻", directive: "full symphonic orchestra, lush strings, woodwinds, timpani, concert-hall reverb" },
  { label: "Lo-Fi", emoji: "🎧", directive: "lo-fi hip-hop instrumental, warm vinyl crackle, mellow jazz chords, soft drums" },
  { label: "Hip Hop", emoji: "🎤", directive: "hip hop beat, heavy 808 bass, crisp trap hi-hats, atmospheric melodic loop" },
  { label: "Ambient", emoji: "🌊", directive: "ambient atmospheric soundscape, ethereal pads, slow evolving textures, dreamy reverb" },
];

const bpmOptions = [
  { label: "80-120 (Medium)", value: "around 100 BPM, medium tempo" },
  { label: "60-80 (Slow)", value: "around 70 BPM, slow contemplative tempo" },
  { label: "120-160 (Fast)", value: "around 140 BPM, fast energetic tempo" },
];

const mixOptions = [
  { label: "Background (-12dB)", value: "mixed as background underscore, subtle and supportive of voiceover" },
  { label: "Subtle (-18dB)", value: "very subtle background ambience, minimal presence" },
  { label: "Prominent (-6dB)", value: "prominent and foreground, full presence and dynamics" },
];

import type { MusicSegment as Segment } from "@/contexts/projectDrafts";

async function pollJob(endpointId: string, jobId: string, timeoutMs = 600_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { data, error } = await supabase.functions.invoke("runpod-gateway", {
      body: { action: "status", endpoint_id: endpointId, job_id: jobId },
    });
    if (error) throw new Error(error.message);
    if (data?.status === "COMPLETED") return data;
    if (["FAILED", "CANCELLED", "TIMED_OUT"].includes(data?.status)) throw new Error(data?.error || "Soundtrack job failed");
    await new Promise((r) => setTimeout(r, 3500));
  }
  throw new Error("Soundtrack generation timed out");
}

const audioOutput = (payload: any) => payload?.output?.output ?? payload?.output ?? payload;

const extractAudioUrl = (payload: any): string | undefined => {
  const n = audioOutput(payload);
  return n?.url || n?.audio_url || n?.ipfs_url;
};

async function rehostAudio(sourceUrl: string, segmentLabel: string) {
  try {
    const { data, error } = await supabase.functions.invoke("rehost-audio", {
      body: { url: sourceUrl, segment_label: segmentLabel },
    });
    if (error || !data?.url) return { url: sourceUrl, rehosted: false };
    return {
      url: data.url as string,
      source_url: sourceUrl,
      storage_path: data.storage_path as string | undefined,
      rehosted: Boolean(data.rehosted),
    };
  } catch {
    return { url: sourceUrl, rehosted: false };
  }
}

const SoundtrackStep = ({ studio = false }: { studio?: boolean }) => {
  const {
    selectedTitle, scriptSections, soundtrackTracks: tracks, setSoundtrackTracks: setTracks,
    musicDraft, setMusicDraft, soundtrackRun, studioSequence, sequenceSoundtrack, setSequenceSoundtrack,
  } = useProject();
  const [genreIdx, setGenreIdx] = useDraftField(musicDraft, setMusicDraft, "genreIdx");
  const [bpmIdx, setBpmIdx] = useDraftField(musicDraft, setMusicDraft, "bpmIdx");
  const [mixIdx, setMixIdx] = useDraftField(musicDraft, setMusicDraft, "mixIdx");
  const [segments, setSegments] = useDraftField(musicDraft, setMusicDraft, "segments");
  const [prompt, setPrompt] = useDraftField(musicDraft, setMusicDraft, "prompt");
  const [promptDuration, setPromptDuration] = useDraftField(musicDraft, setMusicDraft, "promptDuration");
  const [library, setLibrary] = useState<{ name: string; url: string }[]>([]);
  const promptId = useId();
  const durationId = useId();
  const isGenerating = tracks.some((track) => track.status === "generating");
  const useCustomPrompt = studio && !!prompt.trim();

  const loadLibrary = async () => {
    const { data, error } = await supabase.storage.from("soundtracks").list("", {
      limit: 60, sortBy: { column: "created_at", order: "desc" },
    });
    if (error || !data) return;
    const items = data
      .filter((f) => f.name && !f.name.endsWith("/"))
      .map((f) => {
        const { data: pub } = supabase.storage.from("soundtracks").getPublicUrl(f.name);
        return { name: f.name, url: pub.publicUrl };
      });
    setLibrary(items);
  };

  useEffect(() => { if (!studio) void loadLibrary(); }, [studio]);

  const scriptSummary = useMemo(() => {
    const joined = scriptSections.map((s) => `${s.section}: ${s.text}`).join(" ");
    return joined.slice(0, 400);
  }, [scriptSections]);

  const buildPrompt = (seg: Segment) => {
    const genre = genres[genreIdx];
    const bpm = bpmOptions[bpmIdx].value;
    const mix = mixOptions[mixIdx].value;
    const intensityWord = seg.intensity >= 80 ? "very high intensity" : seg.intensity >= 55 ? "high intensity" : seg.intensity >= 35 ? "medium intensity" : "low intensity";
    return [
      `${genre.label} soundtrack — ${genre.directive}.`,
      `Section "${seg.label}": ${seg.mood}. ${intensityWord}.`,
      `${bpm}.`,
      `${mix}.`,
      selectedTitle ? `Composed for a video titled "${selectedTitle}".` : "",
      scriptSummary ? `Script context: ${scriptSummary}.` : "",
      "Instrumental only, no vocals, no lyrics, no spoken word. High-fidelity studio production.",
    ].filter(Boolean).join(" ");
  };

  const updateSegment = (i: number, patch: Partial<Segment>) => {
    setSegments((prev) => prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  };

  const generateAll = async () => {
    if (soundtrackRun.current) return;
    const inputs: { label: string; duration: number; prompt: string }[] = useCustomPrompt
      ? [{ label: "Custom soundtrack", duration: promptDuration, prompt: prompt.trim() }]
      : segments.map((segment) => ({ ...segment, prompt: buildPrompt(segment) }));
    if (!inputs.length) {
      toast({ title: "Add at least one segment", variant: "destructive" });
      return;
    }

    const run = Symbol();
    soundtrackRun.current = run;
    const pending = inputs.map<SoundtrackTrack>((input) => ({
      id: crypto.randomUUID(),
      segment: input.label,
      status: "generating",
      prompt: input.prompt.slice(0, 2000),
      duration: Math.min(47, Math.max(5, input.duration)),
      created_at: Date.now(),
    }));
    const updateTrack = (id: string, patch: Partial<SoundtrackTrack>) =>
      setTracks((previous) => previous.map((track) => track.id === id ? { ...track, ...patch } : track));
    setTracks((previous) => [...pending, ...previous]);

    let failures = 0;
    try {
      for (const track of pending) {
        if (soundtrackRun.current !== run) return;
        try {
          const { data, error } = await supabase.functions.invoke("generate-soundtrack", {
            body: { prompt: track.prompt, duration: track.duration },
          });
          if (error || data?.error) throw new Error(error?.message || data.error);
          if (soundtrackRun.current !== run) return;
          const output = !extractAudioUrl(data) && data?.job_id && data?.endpoint_id
            ? await pollJob(data.endpoint_id, data.job_id)
            : data;
          if (soundtrackRun.current !== run) return;
          const url = extractAudioUrl(output);
          if (!url) throw new Error("No audio URL returned");
          const rehost = await rehostAudio(url, track.segment);
          if (soundtrackRun.current !== run) return;
          const { duration, format } = audioOutput(output) ?? {};
          const storedAudio = { ...track, ...rehost, source_url: rehost.source_url ?? url };
          updateTrack(track.id, {
            ...storedAudio,
            status: "done",
            duration: typeof duration === "number" && Number.isFinite(duration) && duration > 0 ? duration : track.duration,
            format: typeof format === "string" && format ? format : audioFormat(storedAudio) || "wav",
          });
        } catch (error) {
          if (soundtrackRun.current !== run) return;
          failures++;
          updateTrack(track.id, { status: "error", error: error instanceof Error ? error.message : "Soundtrack generation failed." });
        }
      }
      if (failures) {
        toast({
          title: "Finished with errors",
          description: `${failures} of ${pending.length} tracks failed.`,
          variant: "destructive",
        });
      } else {
        toast({ title: "Soundtrack ready" });
      }
      if (!studio) void loadLibrary();
    } finally {
      if (soundtrackRun.current === run) soundtrackRun.current = null;
    }
  };

  const removeTrack = (id: string) => {
    setTracks((previous) => previous.filter((track) => track.id !== id));
    if (sequenceSoundtrack === id) setSequenceSoundtrack("");
  };

  return (
    <div className={studio ? "grid min-w-0 gap-5 2xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]" : "space-y-6"}>
      <section className={studio ? "workspace-card min-w-0 self-start" : "border-t border-border pt-6"}>
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/15">
            <Music className="h-5 w-5 text-primary" />
          </div>
          <h3 className="font-display font-semibold">Music Composer</h3>
        </div>

        {studio && (
          <div className="mb-6 space-y-3">
            <label htmlFor={promptId} className="text-sm font-medium">Music prompt</label>
            <Textarea
              id={promptId}
              value={prompt}
              maxLength={2000}
              rows={3}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Warm piano, soft strings, a slow build, and room for narration"
            />
            {useCustomPrompt ? (
              <div className="flex flex-wrap items-center gap-3">
                <label htmlFor={durationId} className="text-xs font-medium">Duration (seconds)</label>
                <Input id={durationId} type="number" min={5} max={47} className="w-24" value={promptDuration}
                  onChange={(event) => setPromptDuration(Number(event.target.value))} />
                <span className="text-xs text-muted-foreground">5–47s</span>
              </div>
            ) : <p className="text-xs text-muted-foreground">Write a prompt for one track, or use the mood and tempo presets below.</p>}
          </div>
        )}

        {!useCustomPrompt && <>
        <label className="text-xs text-muted-foreground mb-2 block font-medium">Genre</label>
        <div className="flex gap-2 mb-5 overflow-x-auto pb-2">
          {genres.map((g, i) => (
            <button
              key={g.label}
              onClick={() => setGenreIdx(i)}
              aria-pressed={genreIdx === i}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border whitespace-nowrap transition-all ${
                genreIdx === i ? "border-primary/40 bg-primary/8" : "border-border hover:border-primary/20"
              }`}
            >
              <span>{g.emoji}</span>
              <span className="text-xs font-medium text-foreground">{g.label}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 mb-5">
          <div>
            <label className="text-[10px] text-muted-foreground mb-1 block font-medium">BPM Range</label>
            <select
              aria-label="BPM range"
              value={bpmIdx}
              onChange={(e) => setBpmIdx(Number(e.target.value))}
              className="w-full bg-background/80 border border-border rounded-xl px-3 py-2.5 text-sm text-foreground"
            >
              {bpmOptions.map((o, i) => <option key={o.label} value={i}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] text-muted-foreground mb-1 block font-medium">Mix Level</label>
            <select
              aria-label="Mix level"
              value={mixIdx}
              onChange={(e) => setMixIdx(Number(e.target.value))}
              className="w-full bg-background/80 border border-border rounded-xl px-3 py-2.5 text-sm text-foreground"
            >
              {mixOptions.map((o, i) => <option key={o.label} value={i}>{o.label}</option>)}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between mb-2">
          <label className="text-xs text-muted-foreground font-medium">Mood Timeline</label>
          <button
            onClick={() => setSegments((s) => [...s, { label: `Segment ${s.length + 1}`, mood: "Describe mood…", intensity: 50, duration: 15 }])}
            className="text-[10px] text-primary inline-flex items-center gap-1 hover:underline"
          >
            <Plus className="w-3 h-3" /> Add segment
          </button>
        </div>
        <div className="space-y-2 mb-5">
          {segments.map((seg, i) => (
            <div key={i} className="bg-secondary/30 rounded-xl p-3.5 border border-border/50 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  aria-label={`Segment ${i + 1} name`}
                  value={seg.label}
                  onChange={(e) => updateSegment(i, { label: e.target.value })}
                  className="flex-1 bg-background/60 border border-border rounded-lg px-2 py-1.5 text-xs font-medium text-foreground"
                />
                <input
                  type="number"
                  min={5}
                  max={47}
                  aria-label={`Segment ${i + 1} duration`}
                  value={seg.duration}
                  onChange={(e) => updateSegment(i, { duration: Number(e.target.value) })}
                  className="w-20 bg-background/60 border border-border rounded-lg px-2 py-1.5 text-xs text-foreground text-center"
                  title="Duration in seconds (max 47)"
                />
                <span className="text-[10px] text-muted-foreground">sec</span>
                <button
                  onClick={() => setSegments((s) => s.filter((_, idx) => idx !== i))}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-destructive"
                  aria-label="Remove segment"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                aria-label={`Segment ${i + 1} mood`}
                value={seg.mood}
                onChange={(e) => updateSegment(i, { mood: e.target.value })}
                className="w-full bg-background/60 border border-border rounded-lg px-2 py-1.5 text-[11px] text-foreground"
                placeholder="Mood description"
              />
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={100}
                  aria-label={`Segment ${i + 1} intensity`}
                  value={seg.intensity}
                  onChange={(e) => updateSegment(i, { intensity: Number(e.target.value) })}
                  className="flex-1"
                />
                <span className="text-[10px] text-muted-foreground w-10 text-right">{seg.intensity}%</span>
              </div>
            </div>
          ))}
        </div>

        </>}
        <Button onClick={() => void generateAll()} disabled={isGenerating || (!useCustomPrompt && !segments.length)} className="w-full glow-sm h-11">
          {isGenerating ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
          {isGenerating ? "Generating soundtrack…" : studio ? (useCustomPrompt || segments.length === 1 ? "Generate track" : `Generate ${segments.length} tracks`) : "Generate Soundtrack"}
        </Button>
      </section>

      {(studio || tracks.length > 0) && (
        <section className={studio ? "workspace-card min-w-0 self-start" : "border-t border-border pt-6"}>
          <h3 className="mb-4 font-display font-semibold">Project soundtracks</h3>
          {tracks.length ? (
            <div className="space-y-3">
              {tracks.map((track) => (
                <ProjectAudioCard key={track.id} track={track} kind="Soundtrack"
                  selected={sequenceSoundtrack === track.id} exported={studioSequence?.soundtrack?.id === track.id}
                  onToggle={() => setSequenceSoundtrack(sequenceSoundtrack === track.id ? "" : track.id)}
                  onRemove={() => removeTrack(track.id)} />
              ))}
            </div>
          ) : <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Generated tracks for this project will appear here.</p>}
        </section>
      )}

      {!studio && library.length > 0 && (
        <div className="border-t border-border pt-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Library className="w-4 h-4 text-primary" />
              <h3 className="font-display font-semibold text-foreground">Saved Soundtracks Library</h3>
            </div>
            <button onClick={loadLibrary} className="text-[10px] text-primary inline-flex items-center gap-1 hover:underline">
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
          </div>
          <p className="text-[10px] text-muted-foreground mb-3">Every generated track is saved here for reuse across sessions.</p>
          <div className="space-y-2">
            {library.map((item) => (
              <div key={item.name} className="bg-secondary/30 rounded-xl p-3 border border-border/50">
                <p className="text-[10px] text-muted-foreground truncate mb-1.5">{item.name}</p>
                <audio controls src={item.url} className="w-full h-10" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default SoundtrackStep;