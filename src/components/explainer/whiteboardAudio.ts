import type { FilmSceneTiming } from "./renderFilm";

export async function whiteboardAudio(voice: AudioBuffer, timing: FilmSceneTiming, foley?: AudioBuffer) {
  const { sampleRate, numberOfChannels } = voice;
  const frames = Math.round(sampleRate * timing.duration);
  const mixer = new OfflineAudioContext(numberOfChannels, frames, sampleRate);
  const schedule = (buffer: AudioBuffer, start: number) => {
    const source = mixer.createBufferSource();
    source.buffer = buffer;
    source.connect(mixer.destination);
    source.start(start);
  };
  schedule(voice, timing.audioOffset);
  if (foley) schedule(foley, 0);
  const audio = await mixer.startRendering();

  const bytes = new DataView(new ArrayBuffer(44 + frames * numberOfChannels * 2));
  const fourCC = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) bytes.setUint8(offset + i, value.charCodeAt(i));
  };
  fourCC(0, "RIFF");
  bytes.setUint32(4, bytes.byteLength - 8, true);
  fourCC(8, "WAVE");
  fourCC(12, "fmt ");
  bytes.setUint32(16, 16, true);
  bytes.setUint16(20, 1, true);
  bytes.setUint16(22, numberOfChannels, true);
  bytes.setUint32(24, sampleRate, true);
  bytes.setUint32(28, sampleRate * numberOfChannels * 2, true);
  bytes.setUint16(32, numberOfChannels * 2, true);
  bytes.setUint16(34, 16, true);
  fourCC(36, "data");
  bytes.setUint32(40, bytes.byteLength - 44, true);
  for (let channel = 0; channel < numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    for (let frame = 0; frame < frames; frame++) {
      const sample = Math.max(-1, Math.min(1, samples[frame]));
      bytes.setInt16(44 + (frame * numberOfChannels + channel) * 2, sample * (sample < 0 ? 32768 : 32767), true);
    }
  }
  return new Blob([bytes.buffer], { type: "audio/wav" });
}
