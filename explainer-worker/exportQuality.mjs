// Whiteboard scenes intentionally continue drawing after narration ends. Pad only
// that silent hold so final assembly cannot trim away the slower second half.
export function sceneTimingArgs(format, pictureSeconds) {
  if (format !== "whiteboard" || !Number.isFinite(pictureSeconds) || !(pictureSeconds > 0)) return [];
  return ["-af", `apad=whole_dur=${pictureSeconds}`, "-shortest"];
}

export function inspectExport(metadata, width = 1280, height = 720) {
  const video=metadata.streams?.find(s=>s.codec_type==="video");
  const audio=metadata.streams?.find(s=>s.codec_type==="audio");
  const duration=Number(metadata.format?.duration);
  if(video?.codec_name!=="h264" || video.width!==width || video.height!==height || !audio || !(duration>0)){
    throw new Error(`Export inspection failed: expected a playable ${width}×${height} H.264 film with an audio stream.`);
  }
  const videoSeconds=Number(video.duration),audioSeconds=Number(audio.duration);
  if(Number.isFinite(videoSeconds) && Number.isFinite(audioSeconds) && Math.abs(videoSeconds-audioSeconds)>1){
    throw new Error("Export inspection failed: audio and picture durations differ by more than one second.");
  }
  return duration;
}

// Narration owns the timeline. Browser recordings and cached scenes may have
// trailing video frames or a shorter picture stream after timestamp rounding.
export function narrationAlignmentArgs(metadata) {
  const video = metadata.streams?.find(stream => stream.codec_type === "video");
  const audio = metadata.streams?.find(stream => stream.codec_type === "audio");
  const videoSeconds = Number(video?.duration), audioSeconds = Number(audio?.duration);
  if (!(videoSeconds > 0) || !(audioSeconds > 0)) return null;
  if (Math.abs(videoSeconds - audioSeconds) <= 0.1) return null;
  return [
    "-map", "0:v:0", "-map", "0:a:0",
    "-vf", `tpad=stop_mode=clone:stop_duration=${Math.max(0, audioSeconds-videoSeconds)},trim=duration=${audioSeconds},setpts=PTS-STARTPTS`,
    "-af", "asetpts=PTS-STARTPTS",
    "-c:v", "libx264", "-preset", "veryfast", "-threads", "0",
    "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "192k",
    "-movflags", "+faststart",
  ];
}

// Non-whiteboard audio-only retakes still use the duration of the saved picture.
export function fitRetakeNarration(source, target) {
  const hold = Math.min(0.25, target * 0.04);
  const spoken = target - hold;
  let tempo = source / spoken;
  const filters = [];
  while (tempo > 2) { filters.push("atempo=2"); tempo /= 2; }
  while (tempo < 0.5) { filters.push("atempo=0.5"); tempo *= 2; }
  filters.push(`atempo=${tempo.toFixed(8)}`, `atrim=duration=${spoken}`);
  return filters.join(",");
}

export function subtitleSrt(scenes, durations) {
  let elapsed = 0;
  const stamp = seconds => new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23).replace(".", ",");
  const cues = [];
  for (const [i, scene] of scenes.entries()) {
    const duration = durations[i], timing = scene.board_timing ?? scene.passage_timing ?? scene.data_timing;
    const offset = Math.min(duration, timing?.audioOffset ?? 0);
    const speech = Math.min(duration - offset, timing?.narrationSeconds ?? scene.narration_seconds ?? duration);
    if (scene.line && speech > 0) {
      const start = elapsed + offset;
      cues.push([cues.length + 1, stamp(start) + " --> " + stamp(start + speech), scene.line].join("\n"));
    }
    elapsed += duration;
  }
  return cues.length ? cues.join("\n\n") + "\n" : "";
}
