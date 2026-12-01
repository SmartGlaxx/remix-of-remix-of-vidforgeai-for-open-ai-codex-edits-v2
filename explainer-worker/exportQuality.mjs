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
