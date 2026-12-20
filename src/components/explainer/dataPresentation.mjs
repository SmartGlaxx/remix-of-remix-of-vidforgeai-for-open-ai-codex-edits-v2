// Times are seconds on the assembled film, including previously saved clips.
// A video with a chosen animation look is drawn as diagrams throughout, so a
// repeated chart type changes colour instead of becoming an illustration.
export function choosePresentation(scene, history, start, diagramsOnly = false) {
  const family = scene.chart.type;
  if (diagramsOnly) return {family, variant:history.length, theme:"dark", reason:scene.chart.title};
  const last = history.filter(entry => entry.family === family).at(-1);
  const reason = scene.reprise_reason?.trim();
  if (scene.visual_mode === "illustration" || (last && (start-last.end < 300 || !reason))) {
    return {family:"illustration", variant:history.length, reason:"Show the subject of this beat"};
  }
  return {family, variant:last ? last.variant+1 : 0, reason:last ? reason : scene.chart.title};
}
