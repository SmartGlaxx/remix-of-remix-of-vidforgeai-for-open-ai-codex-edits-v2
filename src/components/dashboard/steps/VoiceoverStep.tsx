import { generateNarration } from "@/lib/generateNarration";
import { useState, useRef, useEffect } from "react";
import {
  Volume2, Mic, Play, Pause, Download, Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { VoiceSettings, narrationVoice } from "@/components/explainer/VoiceSettings";
import { useProject } from "@/contexts/ProjectContext";

const VoiceoverStep = () => {
  const { scriptSections, scriptDraft, voice: ctxVoice, setVoice: setCtxVoice, voiceEmotion, setVoiceEmotion, setAudioDuration, voiceoverTracks, setVoiceoverTracks } = useProject();
  const scriptText = scriptSections.map((s) => s.text).join("\n\n").trim();
  const selectedVoice = narrationVoice(ctxVoice);
  const [text, setText] = useState(scriptText);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState("");
  const [audioUrl, setAudioUrl] = useState<string | null>(voiceoverTracks.filter(track => track.status === "done" && track.url).at(-1)?.url ?? null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    if (!text && scriptText) setText(scriptText);
  }, [scriptText]);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Main audio event listeners
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => setCurrentTime(audio.currentTime);
    const onDur = () => {
      setDuration(audio.duration);
      if (isFinite(audio.duration)) setAudioDuration(audio.duration);
    };
    const onEnd = () => setIsPlaying(false);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onDur);
    audio.addEventListener("ended", onEnd);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onDur);
      audio.removeEventListener("ended", onEnd);
    };
  }, [audioUrl]);

  const handleGenerate = async () => {
    if (!text.trim()) {
      toast.error("Please enter text to generate speech");
      return;
    }
    setIsGenerating(true);
    try {
      const data = await generateNarration({
        text: text.trim(),
        voice: selectedVoice,
        emotion:voiceEmotion,
        response_format: "mp3",
        ...(scriptDraft?.productionHook?.plan ? {word_timing:true} : {}),
      }, (part,total) => setGenerationProgress(`Generating part ${part} of ${total}…`));
      if (!data.audio_url) throw new Error("No voiceover audio returned");
      setAudioUrl(data.audio_url);
      setVoiceoverTracks(previous => [...previous, { id: crypto.randomUUID(), segment: text.trim().slice(0, 80), status: "done", url: data.audio_url, prompt: text.trim(), format: data.format ?? "mp3", ...(Array.isArray(data.wordTimings) ? {wordTimings:data.wordTimings} : {}), created_at: Date.now() }]);
      toast.success(`Generated ${data.characters} characters of speech`);
    } catch (err: any) {
      console.error("TTS error:", err);
      toast.error(err.message || "Failed to generate speech");
    } finally {
      setIsGenerating(false);
      setGenerationProgress("");
    }
  };

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  return (
    <div className="space-y-6">
      {/* Text input */}
      <div className="glass-card p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-primary/15 flex items-center justify-center border border-primary/20">
            <Mic className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h3 className="font-display font-semibold text-foreground">Voice Studio</h3>
            <p className="text-xs text-muted-foreground">
              Generate and preview your voiceover
            </p>
          </div>
        </div>

        <Textarea
          placeholder="Enter or paste your script here..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="min-h-[120px] bg-background/60 border-border/50 mb-2 resize-none"
        />
        <div className="flex justify-between text-[10px] text-muted-foreground mb-5">
          <span>{text.length.toLocaleString()} characters</span>
          <span>Long scripts are split into 5,000-character parts</span>
        </div>

        <div className="mb-5">
          <VoiceSettings value={selectedVoice} onChange={setCtxVoice} emotion={voiceEmotion} onEmotionChange={setVoiceEmotion} disabled={isGenerating} />
        </div>

        <Button
          onClick={handleGenerate}
          disabled={isGenerating || !text.trim()}
          className="w-full glow-sm h-11"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" /> {generationProgress || "Generating..."}
            </>
          ) : (
            <>
              <Mic className="w-4 h-4 mr-2" /> Generate Voiceover
            </>
          )}
        </Button>
      </div>

      {/* Audio preview */}
      {audioUrl && (
        <div className="glass-card p-6">
          <h3 className="font-display font-semibold text-foreground mb-4">Generated Audio</h3>
          <audio ref={audioRef} src={audioUrl} preload="metadata" />
          <div className="bg-background/60 rounded-xl p-5 border border-border/50">
            <div className="flex items-center gap-4 mb-4">
              <button
                onClick={togglePlay}
                className="w-12 h-12 rounded-full bg-primary flex items-center justify-center shadow-lg shadow-primary/30 hover:shadow-primary/40 transition-shadow flex-shrink-0"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 text-primary-foreground" />
                ) : (
                  <Play className="w-5 h-5 text-primary-foreground ml-0.5" />
                )}
              </button>
              <div className="flex-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
                  <span>{formatTime(currentTime)}</span>
                  <span>{duration ? formatTime(duration) : "0:00"}</span>
                </div>
                <div
                  className="h-2 bg-muted rounded-full overflow-hidden cursor-pointer"
                  onClick={(e) => {
                    if (!audioRef.current || !duration) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pct = (e.clientX - rect.left) / rect.width;
                    audioRef.current.currentTime = pct * duration;
                  }}
                >
                  <div
                    className="h-full bg-gradient-to-r from-primary to-accent rounded-full transition-all"
                    style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}
                  />
                </div>
              </div>
              <a
                href={audioUrl}
                download
                className="w-8 h-8 rounded-lg bg-secondary/60 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
              >
                <Download className="w-4 h-4" />
              </a>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
              <Volume2 className="w-3 h-3" />
              <span>•</span>
              <span>Delivery · {voiceEmotion}</span>
              <span>•</span>
              <span>Format: {voiceoverTracks.at(-1)?.format?.toUpperCase() ?? "MP3"}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VoiceoverStep;
