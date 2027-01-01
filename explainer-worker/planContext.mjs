// Rebuilt from durable scenes, including after a lease handoff. No additional AI request.
export function planContext(scenes,total,seconds) {
  const directions=scenes.map(scene=>scene.direction).filter(Boolean);
  const states=Object.fromEntries(directions.map(beat=>[beat.location+" / "+beat.subject,beat.after]));
  let span=0, first=directions.length;
  while(first>0 && span<300 && directions.length-first<60)span+=directions[--first].seconds;
  const voices=Object.fromEntries(directions.filter(d=>d.speaker && d.voice).map(d=>[d.speaker,d.voice]));
  return {voices,production:(scenes.find(s=>s.production?.whiteboardLead) ?? scenes.find(s=>s.production))?.production,states:Object.fromEntries(Object.entries(states).slice(-48)),recent:directions.slice(first),start:scenes.length,total,seconds};
}

export function plannedSceneCount(format, seconds) {
  return format === "data" && seconds === 30 ? 4 : Math.ceil(seconds / 10);
}

export function isPlannedScene(scene) {
  return typeof scene?.line === "string" && (!!scene.line.trim() || scene.direction?.sound === "silence")
    && typeof scene.prompt === "string" && !!scene.prompt.trim()
    && typeof scene.label === "string" && !!scene.label.trim();
}
