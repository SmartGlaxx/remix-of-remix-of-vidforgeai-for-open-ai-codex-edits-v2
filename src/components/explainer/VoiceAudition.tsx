import { useId, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { stripPerformanceTags } from "../../../supabase/functions/_shared/narrationPerformance";
import type { NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";

const MAX_TRIAL_LENGTH = 300;
type AudioClip = { url: string; label: string };

export function VoiceAudition({ voice, voiceName, previewUrl, emotion, disabled }: {
  voice: string; voiceName: string; previewUrl?: string; emotion?: NarrationEmotion; disabled?: boolean;
}) {
  const countId = useId();
  const trialPlayerId = useId();
  const [sentence, setSentence] = useState("Hello! Let's bring this story to life together.");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [sampleClip, setSampleClip] = useState<AudioClip>();
  const [trialClip, setTrialClip] = useState<AudioClip>();
  const [activePreview, setActivePreview] = useState<"sample" | "trial">();
  const [readyUrl, setReadyUrl] = useState<string>();
  const [requestedTrial, setRequestedTrial] = useState(false);
  const cache = useRef(new Map<string, string>());
  const lock = useRef(false);
  const samplePlayer = useRef<HTMLAudioElement>(null);
  const trialPlayer = useRef<HTMLAudioElement>(null);
  const trialReady = !!trialClip && trialClip.url === readyUrl;
  const hasSpokenText = Boolean(stripPerformanceTags(sentence));

  async function generateTrial() {
    if (lock.current) return;
    lock.current = true;
    setRequestedTrial(true);
    setBusy(true); setError("");
    samplePlayer.current?.pause();
    trialPlayer.current?.pause();
    const text = sentence.trim().slice(0, MAX_TRIAL_LENGTH);
    try {
      if (!stripPerformanceTags(text)) throw new Error("Enter spoken text first.");
      setStatus("Generating trial sentence…");
      const key = JSON.stringify([voice, emotion ?? "neutral", text]);
      let url = cache.current.get(key);
      if (!url) {
        const { data, error: requestError } = await supabase.functions.invoke("generate-speech", {
          body: { text, voice, emotion: emotion ?? "neutral", response_format: "mp3" },
        });
        if (requestError || data?.error) throw new Error(data?.error ?? requestError?.message ?? "Audio generation failed.");
        if (typeof data?.audio_url !== "string" || !data.audio_url.startsWith("https://")) throw new Error("No playable audio was returned.");
        url = data.audio_url;
        cache.current.set(key, url);
      }
      setTrialClip({ url, label: `${voiceName} · Sentence trial` });
      setActivePreview("trial");
      setStatus(url === readyUrl ? "Trial ready. Press play to listen." : "Loading trial audio…");
    } catch (e) {
      setError((e as Error).message);
      setStatus("");
    } finally { setBusy(false); lock.current = false; }
  }

  async function playTrial() {
    const audio = trialPlayer.current;
    if (!audio || !trialReady) return;
    samplePlayer.current?.pause();
    setActivePreview("trial");
    setError("");
    setStatus("Trial ready. Press play to listen.");
    try {
      audio.currentTime = 0;
      await audio.play();
    } catch {
      setError("Audio could not play. Try the saved audio link below.");
    }
  }

  return <div role="region" aria-label="Voice trial" className="space-y-3">
    <label className="block text-sm font-medium">Trial sentence
      <textarea aria-describedby={countId} className="mt-1.5 w-full rounded-lg border border-primary/30 bg-background/90 p-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary" rows={2} maxLength={MAX_TRIAL_LENGTH} value={sentence} disabled={disabled || busy} onChange={e => setSentence(e.target.value)} />
    </label>
    <p id={countId} className="text-right text-xs text-muted-foreground">{sentence.length}/{MAX_TRIAL_LENGTH}</p>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" disabled={disabled || busy || !previewUrl} onClick={() => {
        trialPlayer.current?.pause();
        if (sampleClip?.url === previewUrl && samplePlayer.current) {
          samplePlayer.current.currentTime = 0;
          void samplePlayer.current.play()?.catch(() => {});
        } else {
          samplePlayer.current?.pause();
          setSampleClip({ url: previewUrl!, label: `${voiceName} · Voice sample` });
        }
        setActivePreview("sample");
        setError(""); setStatus("Voice sample ready. Press play to listen.");
      }}><Volume2 />Voice</Button>
      <div role="group" aria-label="Mood preview" className="inline-flex rounded-md bg-secondary">
        <Button type="button" variant="secondary" size="sm" className="rounded-r-none border-r border-border"
          aria-label="Play mood preview" aria-controls={trialPlayerId} disabled={disabled || busy || !trialReady} onClick={() => void playTrial()}>
          <Volume2 aria-hidden="true" />
        </Button>
        <Button type="button" variant="secondary" size="sm" className="rounded-l-none"
          disabled={disabled || busy || !hasSpokenText} onClick={() => void generateTrial()}>
          {requestedTrial ? "Try another preview" : "Preview with mood"}
        </Button>
      </div>
    </div>
    {!previewUrl && <p className="text-xs text-muted-foreground">No recorded sample for this voice. Try your own sentence instead.</p>}
    <p className="text-xs text-muted-foreground">Voice samples are free to replay. Short sentence trials use ElevenLabs credits and stay separate from your main narration.</p>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {([
      ["sample", sampleClip, samplePlayer],
      ["trial", trialClip, trialPlayer],
    ] as const).map(([kind, clip, player]) => clip && <div key={kind} hidden={activePreview !== kind} className="space-y-2">
      <p className="text-xs text-muted-foreground">{clip.label}</p>
      <audio ref={player} id={kind === "trial" ? trialPlayerId : undefined} key={clip.url} autoPlay={kind === "sample"}
        preload={kind === "trial" ? "auto" : undefined} aria-label="Voice audio preview" controls className="w-full" src={clip.url}
        onCanPlay={() => {
          if (kind !== "trial") return;
          setReadyUrl(clip.url);
          if (activePreview === "trial" && !busy) setStatus("Trial ready. Press play to listen.");
        }}
        onError={() => {
          if (kind === "trial") setReadyUrl(undefined);
          if (activePreview === kind) {
            setStatus("");
            setError("Audio could not play. Try the saved audio link below; no new audio was generated.");
          }
        }} />
      <a className="text-sm text-primary underline" href={clip.url} target="_blank" rel="noopener noreferrer">Open saved audio</a>
    </div>)}
  </div>;
}
