// Whiteboard scenes intentionally continue drawing after narration ends. Pad only
// that silent hold so final assembly cannot trim away the slower second half.
export function sceneTimingArgs(format, pictureSeconds) {
  if (format !== "whiteboard" || !Number.isFinite(pictureSeconds) || !(pictureSeconds > 0)) return [];
  return ["-af", `apad=whole_dur=${pictureSeconds}`, "-shortest"];
}

export function inspectExport(metadata) {
  const video=metadata.streams?.find(s=>s.codec_type==="video");
  const audio=metadata.streams?.find(s=>s.codec_type==="audio");
  const duration=Number(metadata.format?.duration);
  if(video?.codec_name!=="h264" || video.width!==1280 || video.height!==720 || !audio || !(duration>0)){
    throw new Error("Export inspection failed: expected a playable 1280×720 H.264 film with an audio stream.");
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
