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

// Fit the whole board to the requested runtime, using measured speech instead
// of guessing from the number of words in each scene.
export function whiteboardTimeline(narration, seconds) {
  const sum = narration.reduce((total, value) => total + value, 0);
  if (!(sum > 0) || !narration.every(value => Number.isFinite(value) && value > 0)) {
    throw new Error("Whiteboard narration has an unreadable duration.");
  }
  const frames = Math.round(seconds * 30);
  let elapsed = 0;
  let start = 0;
  return narration.map((value, i) => {
    elapsed += value;
    const remaining = narration.length - i - 1;
    const end = Math.min(frames - remaining, Math.max(start + 1, Math.round(frames * elapsed / sum)));
    const duration = (end - start) / 30;
    start = end;
    return duration;
  });
}

export function whiteboardVoiceFilter(source, target) {
  const hold = Math.min(0.25, target * 0.04);
  const spoken = target - hold;
  let tempo = source / spoken;
  const filters = [];
  while (tempo > 2) { filters.push("atempo=2"); tempo /= 2; }
  while (tempo < 0.5) { filters.push("atempo=0.5"); tempo *= 2; }
  filters.push(`atempo=${tempo.toFixed(8)}`, `atrim=duration=${spoken}`);
  return filters.join(",");
}
