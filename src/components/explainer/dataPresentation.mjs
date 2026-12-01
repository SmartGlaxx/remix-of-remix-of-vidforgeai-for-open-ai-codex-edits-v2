// Times are seconds on the assembled film, including previously saved clips.
export function choosePresentation(scene, history, start) {
  const family = scene.chart.type;
  const last = history.filter(entry => entry.family === family).at(-1);
  const reason = scene.reprise_reason?.trim();
  if (scene.visual_mode === "illustration" || (last && (start-last.end < 300 || !reason))) {
    return {family:"illustration", variant:history.length, reason:"Show the subject of this beat"};
  }
  return {family, variant:last ? last.variant+1 : 0, reason:last ? reason : scene.chart.title};
}
