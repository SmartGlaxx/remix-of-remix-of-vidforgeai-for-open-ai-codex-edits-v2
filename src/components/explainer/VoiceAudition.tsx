import { useRef, useState } from "react";
import { ChevronDown, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { narrationTokens, stripPerformanceTags } from "../../../supabase/functions/_shared/narrationPerformance";
import type { NarrationEmotion } from "../../../supabase/functions/_shared/narrationEmotion";

// Keep performance cues intact and stay below the speech service's 10,000-character cap.
export function auditionParts(text: string) {
  const parts: string[] = [];
  let part = "";
  for (const token of narrationTokens(text)) {
    if (token.length > 9000) throw new Error("A narration word or cue is too long. Shorten it before generating audio.");
    if (part && part.length + token.length + 1 > 9000) { parts.push(part); part = ""; }
    part += (part ? " " : "") + token;
  }
  if (part && stripPerformanceTags(part)) parts.push(part);
  return parts;
}

export function VoiceAudition({ voice, voiceName, previewUrl, narration = "", emotion, disabled }: {
  voice: string; voiceName: string; previewUrl?: string; narration?: string; emotion?: NarrationEmotion; disabled?: boolean;
}) {
  const [sentence, setSentence] = useState("Hello! Let's bring this story to life together.");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [clips, setClips] = useState<{ url: string; label: string }[]>([]);
  const cache = useRef(new Map<string, string>());
  const lock = useRef(false);
  const player = useRef<HTMLAudioElement>(null);
  const [playingPart, setPlayingPart] = useState(0);

  async function generate(full: boolean) {
    if (lock.current) return;
    lock.current = true;
    setConfirm(false); setBusy(true); setError(""); player.current?.pause();
    const text = full ? narration : sentence;
    const completed: { url: string; label: string }[] = [];
    try {
      if (!stripPerformanceTags(text)) throw new Error("Enter spoken text first.");
      const parts = auditionParts(text);
      for (const [index, part] of parts.entries()) {
        setStatus(`Generating ${full ? "script" : "trial"} audio ${index + 1} of ${parts.length}…`);
        const key = JSON.stringify([voice, emotion, part]);
        let url = cache.current.get(key);
        if (!url) {
          const { data, error: requestError } = await supabase.functions.invoke("generate-speech", {
            body: { text: part, voice, emotion: emotion ?? "neutral", response_format: "mp3" },
          });
          if (requestError || data?.error) throw new Error(data?.error ?? requestError?.message ?? "Audio generation failed.");
          if (typeof data?.audio_url !== "string" || !data.audio_url.startsWith("https://")) throw new Error("No playable audio was returned.");
          url = data.audio_url;
          cache.current.set(key, url);
        }
        completed.push({ url, label: `${voiceName} · ${full ? `Script part ${index + 1} of ${parts.length}` : "Sentence trial"}` });
        setClips([...completed]); setPlayingPart(0);
      }
      setStatus("Audio ready. Press play to listen.");
    } catch (e) {
      setError(`${(e as Error).message} Completed parts are retained; retrying here reuses them.`);
      setStatus("");
    } finally { setBusy(false); lock.current = false; }
  }

  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" disabled={disabled || busy || !previewUrl} onClick={() => {
        player.current?.pause(); setClips([{ url: previewUrl!, label: `${voiceName} · Voice sample` }]);
        setPlayingPart(0); setError(""); setStatus("Voice sample ready. Press play to listen.");
      }}><Volume2 />Try voice</Button>
      <DropdownMenu><DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" disabled={disabled || busy}>Try &amp; generate<ChevronDown /></Button>
      </DropdownMenuTrigger><DropdownMenuContent align="start">
        <DropdownMenuItem disabled={!stripPerformanceTags(sentence)} onSelect={() => void generate(false)}>Try my sentence</DropdownMenuItem>
        <DropdownMenuItem disabled={!stripPerformanceTags(narration)} onSelect={() => setConfirm(true)}>Generate whole script audio</DropdownMenuItem>
      </DropdownMenuContent></DropdownMenu>
    </div>
    {!previewUrl && <p className="text-xs text-muted-foreground">No recorded sample for this voice. Try your own sentence instead.</p>}
    <label className="block text-sm font-medium">Trial sentence
      <textarea className="mt-2 w-full rounded-lg border border-border bg-background p-2 text-foreground" rows={2} maxLength={300} value={sentence} disabled={disabled || busy} onChange={e => setSentence(e.target.value)} />
    </label>
    <p className="text-xs text-muted-foreground">Voice samples are free to replay. Sentence trials and whole-script generation use ElevenLabs credits. This is a listening preview; video generation creates its own narration.</p>
    {!stripPerformanceTags(narration) && <p className="text-xs text-muted-foreground">Draft narration first to generate whole-script audio.</p>}
    {confirm && <div className="space-y-2 rounded-lg border border-border p-3">
      <p className="text-sm">Generate the current script with {voiceName}? Long scripts play in parts. This uses ElevenLabs credits.</p>
      <div className="flex flex-wrap gap-2"><Button type="button" disabled={disabled || busy} onClick={() => void generate(true)}>Confirm audio generation</Button><Button type="button" variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button></div>
    </div>}
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!!clips.length && <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{clips[playingPart]?.label}</p>
      <audio ref={player} key={clips[playingPart]?.url} aria-label="Voice audio preview" controls className="w-full" src={clips[playingPart]?.url} onError={() => setError("Audio could not play. Try the saved audio link below; no new audio was generated.")} />
      <div className="flex flex-wrap gap-2">{clips.map((clip, index) => <Button key={`${clip.url}-${index}`} type="button" size="sm" variant={playingPart === index ? "secondary" : "outline"} onClick={() => { player.current?.pause(); setPlayingPart(index); }}>Play part {index + 1}</Button>)}</div>
      <a className="text-sm text-primary underline" href={clips[playingPart]?.url} target="_blank" rel="noopener noreferrer">Open saved audio</a>
    </div>}
  </div>;
}