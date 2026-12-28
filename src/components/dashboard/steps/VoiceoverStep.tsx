import { generateNarration } from "@/lib/generateNarration";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  Volume2, Mic, Play, Pause, Download, Loader2, Globe, Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { EmotionSelect, narrationVoice, narratorVoices, useNarratorCatalog } from "@/components/explainer/VoiceSettings";
import { useProject } from "@/contexts/ProjectContext";

async function invokeSpeech(body:Record<string, unknown>) {
  const data = await generateNarration(body as Record<string, unknown> & {text:string});
  if (data?.error || !data?.audio_url) throw new Error(data?.error ?? "ElevenLabs returned no audio.");
  return data;
}

const sampleText = "Hello, this is a sample of my voice.";

const languages = [{code:"en-us",label:"English"}];

const VoiceoverStep = () => {
  const { scriptSections, scriptDraft, voice: ctxVoice, setVoice: setCtxVoice, voiceEmotion, setVoiceEmotion, setAudioDuration, voiceoverTracks, setVoiceoverTracks } = useProject();
  const scriptText = scriptSections.map((s) => s.text).join("\n\n").trim();
  const [selectedVoice, setSelectedVoice] = useState(narrationVoice(ctxVoice));
  const [text, setText] = useState(scriptText);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState("");
  const [audioUrl, setAudioUrl] = useState<string | null>(voiceoverTracks.filter(track => track.status === "done" && track.url).at(-1)?.url ?? null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [langFilter, setLangFilter] = useState("en-us");
  const [searchQuery, setSearchQuery] = useState("");

  // If script becomes available later (user navigated back), prefill once when empty
  useEffect(() => {
    if (!text && scriptText) setText(scriptText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptText]);

  // Sample audio state
  const [sampleCache, setSampleCache] = useState<Record<string, string>>({});
  const [loadingSample, setLoadingSample] = useState<string | null>(null);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);

  // Main generation audio
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const { catalog, catalogError } = useNarratorCatalog();
  const allVoices = useMemo(() => [...narratorVoices, ...catalog].map(voice => ({
    ...voice, style: "ElevenLabs", lang: "en-us",
  })), [catalog]);
  const filteredVoices = allVoices.filter((v) => {
    const matchesLang = langFilter === "all" || v.lang === langFilter;
    const matchesSearch =
      searchQuery === "" ||
      v.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      v.style.toLowerCase().includes(searchQuery.toLowerCase()) ||
      v.accent.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesLang && matchesSearch;
  });

  const selectedVoiceData = allVoices.find((v) => v.id === selectedVoice);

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

  // Stop sample audio when component unmounts
  useEffect(() => {
    return () => {
      if (sampleAudioRef.current) {
        sampleAudioRef.current.pause();
        sampleAudioRef.current = null;
      }
    };
  }, []);

  const stopSampleAudio = useCallback(() => {
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      sampleAudioRef.current.currentTime = 0;
    }
    setPlayingVoiceId(null);
  }, []);

  const handleSamplePlay = useCallback(
    async (voiceId: string, e: React.MouseEvent) => {
      e.stopPropagation();

      // If this voice is already playing, pause it
      if (playingVoiceId === voiceId) {
        stopSampleAudio();
        return;
      }

      // Stop any currently playing sample
      stopSampleAudio();

      const cacheKey = `${voiceId}:${voiceEmotion}`;
      if (sampleCache[cacheKey]) {
        const audio = new Audio(sampleCache[cacheKey]);
        sampleAudioRef.current = audio;
        setPlayingVoiceId(voiceId);
        audio.onended = () => setPlayingVoiceId(null);
        audio.play().catch(() => setPlayingVoiceId(null));
        return;
      }

      // Generate sample
      const voice = allVoices.find((v) => v.id === voiceId);
      if (!voice) return;

      setLoadingSample(voiceId);
      try {
        const url = voice.previewUrl || (await invokeSpeech({
          text: sampleText,
          voice: voiceId,
          emotion:voiceEmotion,
          response_format: "mp3",
          language: voice.lang,
        })).audio_url;
        setSampleCache((prev) => ({ ...prev, [cacheKey]: url }));

        const audio = new Audio(url);
        sampleAudioRef.current = audio;
        setPlayingVoiceId(voiceId);
        audio.onended = () => setPlayingVoiceId(null);
        audio.play().catch(() => setPlayingVoiceId(null));
      } catch (err: any) {
        console.error("Sample generation error:", err);
        toast.error(err.message || "Failed to generate voice sample");
      } finally {
        setLoadingSample(null);
      }
    },
    [playingVoiceId, sampleCache, stopSampleAudio, voiceEmotion, allVoices]
  );

  const handleVoiceSelect = (voiceId: string) => {
    // Stop sample if switching voice
    if (playingVoiceId && playingVoiceId !== voiceId) {
      stopSampleAudio();
    }
    setSelectedVoice(voiceId);
    setCtxVoice(voiceId);
  };

  const handleGenerate = async () => {
    if (!text.trim()) {
      toast.error("Please enter text to generate speech");
      return;
    }
    stopSampleAudio();
    setIsGenerating(true);
    try {
      const voice = allVoices.find((v) => v.id === selectedVoice);
      const data = await generateNarration({
        text: text.trim(),
        voice: selectedVoice,
        emotion:voiceEmotion,
        response_format: "mp3",
        ...(scriptDraft?.productionHook?.plan ? {word_timing:true} : {}),
        language: voice?.lang || "en-us",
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
    stopSampleAudio();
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
              Generate AI voiceover • Click play on any voice to preview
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

        {/* Language filter */}
        <div className="flex items-center gap-2 mb-4">
          <Globe className="w-4 h-4 text-muted-foreground" />
          <select
            value={langFilter}
            onChange={(e) => setLangFilter(e.target.value)}
            className="text-xs bg-background/60 border border-border/50 rounded-lg px-3 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
          >
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <div className="flex-1 relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search voices..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs bg-background/60 border border-border/50 rounded-lg pl-8 pr-3 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
            />
          </div>
        </div>

        {/* Voice grid */}
        <div className="grid grid-cols-2 gap-2 mb-5 max-h-[320px] overflow-y-auto pr-1">
          {filteredVoices.map((voice) => {
            const isThisPlaying = playingVoiceId === voice.id;
            const isThisLoading = loadingSample === voice.id;
            const hasCached = !!sampleCache[`${voice.id}:${voiceEmotion}`];

            return (
              <div
                key={voice.id}
                role="button"
                tabIndex={0}
                onClick={() => handleVoiceSelect(voice.id)}
                className={`p-3 rounded-xl border text-left transition-all group relative cursor-pointer ${
                  selectedVoice === voice.id
                    ? "border-primary/40 bg-primary/8 shadow-lg shadow-primary/5"
                    : "border-border hover:border-primary/20 hover:bg-secondary/30"
                }`}
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-bold ${
                      selectedVoice === voice.id
                        ? "bg-primary/20 text-primary"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {voice.name[0]}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-sm font-medium text-foreground block truncate">
                      {voice.name}
                    </span>
                    <span className="text-[10px] text-muted-foreground">{voice.style}</span>
                  </div>

                  {/* Play/Pause sample button */}
                  <div
                    role="button"
                    onClick={(e) => handleSamplePlay(voice.id, e)}
                    className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 transition-all ${
                      isThisPlaying
                        ? "bg-primary text-primary-foreground shadow-md shadow-primary/30"
                        : isThisLoading
                        ? "bg-primary/20 text-primary"
                        : hasCached
                        ? "bg-primary/15 text-primary hover:bg-primary/25"
                        : "bg-secondary text-muted-foreground hover:bg-primary/20 hover:text-primary"
                    }`}
                  >
                    {isThisLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : isThisPlaying ? (
                      <Pause className="w-3 h-3" />
                    ) : (
                      <Play className="w-3 h-3 ml-0.5" />
                    )}
                  </div>
                </div>

                {/* Sample text preview */}
                <p className="text-[10px] text-muted-foreground/70 leading-tight line-clamp-2 mb-1.5 italic">
                  "{voice.previewUrl ? "ElevenLabs voice preview" : sampleText}
                  ..."
                </p>

                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  <span className="px-1.5 py-0.5 rounded bg-secondary/60">{voice.accent}</span>
                  <span className="capitalize">{voice.gender}</span>
                  {hasCached && (
                    <span className="ml-auto text-primary/60">
                      <Volume2 className="w-3 h-3 inline" />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {filteredVoices.length === 0 && (
            <p className="col-span-2 text-center text-xs text-muted-foreground py-8">
              No voices match your filters
            </p>
          )}
        </div>

        <div className="mb-5">
          <EmotionSelect label="Default vocal delivery" value={voiceEmotion} onChange={value => {stopSampleAudio();setVoiceEmotion(value);}} disabled={isGenerating} />
          {catalogError && <p role="status" className="mt-1 text-xs text-muted-foreground">{catalogError}</p>}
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
              {selectedVoiceData && (
                <span className="ml-1 opacity-70">• {selectedVoiceData.name}</span>
              )}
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
              <span>Voice: {selectedVoiceData?.name}</span>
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
