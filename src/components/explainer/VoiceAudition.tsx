import { useId, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { stripPerformanceTags } from "../../../supabase/functions/_shared/narrationPerformance";
import type { NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";

const MAX_TRIAL_LENGTH = 300;

export function VoiceAudition({ voice, voiceName, previewUrl, emotion, disabled }: {
  voice: string; voiceName: string; previewUrl?: string; emotion?: NarrationEmotion; disabled?: boolean;
}) {
  const countId = useId();
  const [sentence, setSentence] = useState("Hello! Let's bring this story to life together.");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [clip, setClip] = useState<{ url: string; label: string; sample?: boolean } | null>(null);
  const cache = useRef(new Map<string, string>());
  const lock = useRef(false);
  const player = useRef<HTMLAudioElement>(null);
  const hasSpokenText = Boolean(stripPerformanceTags(sentence));

  async function generateTrial() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setError(""); player.current?.pause();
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
      setClip({ url, label: `${voiceName} · Sentence trial` });
      setStatus("Trial ready. Press play to listen.");
    } catch (e) {
      setError((e as Error).message);
      setStatus("");
    } finally { setBusy(false); lock.current = false; }
  }

  return <div role="region" aria-label="Voice trial" className="space-y-3">
    <label className="block text-sm font-medium">Trial sentence
      <textarea aria-describedby={countId} className="mt-1.5 w-full rounded-lg border border-primary/30 bg-background/90 p-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary" rows={2} maxLength={MAX_TRIAL_LENGTH} value={sentence} disabled={disabled || busy} onChange={e => setSentence(e.target.value)} />
    </label>
    <p id={countId} className="text-right text-xs text-muted-foreground">{sentence.length}/{MAX_TRIAL_LENGTH}</p>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" disabled={disabled || busy || !previewUrl} onClick={() => {
        if (clip?.sample && clip.url === previewUrl && player.current) {
          player.current.currentTime = 0;
          void player.current.play()?.catch(() => {});
        } else {
          player.current?.pause();
          setClip({ url: previewUrl!, label: `${voiceName} · Voice sample`, sample: true });
        }
        setError(""); setStatus("Voice sample ready. Press play to listen.");
      }}><Volume2 />Voice</Button>
      <Button type="button" variant="secondary" size="sm" disabled={disabled || busy || !hasSpokenText} onClick={() => void generateTrial()}>
        Preview with mood
      </Button>
    </div>
    {!previewUrl && <p className="text-xs text-muted-foreground">No recorded sample for this voice. Try your own sentence instead.</p>}
    <p className="text-xs text-muted-foreground">Voice samples are free to replay. Short sentence trials use ElevenLabs credits and stay separate from your main narration.</p>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {clip && <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{clip.label}</p>
      <audio ref={player} key={clip.url} autoPlay={clip.sample} aria-label="Voice audio preview" controls className="w-full" src={clip.url} onError={() => setError("Audio could not play. Try the saved audio link below; no new audio was generated.")} />
      <a className="text-sm text-primary underline" href={clip.url} target="_blank" rel="noopener noreferrer">Open saved audio</a>
    </div>}
  </div>;
}