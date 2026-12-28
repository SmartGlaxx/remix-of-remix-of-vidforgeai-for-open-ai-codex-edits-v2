import { whiteboardForeground } from "./formatArt.mjs";
import { isWhiteboardTransition, paintsWhiteboardTransition, pickWhiteboardTransition, whiteboardTransitionSeconds } from "./whiteboardTransitions.mjs";

// Derive the edit once from all planned beats, independent of worker batch size.
export function arrangeScenes(scenes,format,transitionMode="auto", continueWhiteboard = false) {
  let sceneNumber=0,shotNumber=0,groupStart=0;
  let previousEffect;
  const sharedCamera=["illustrated","silhouette","papercut"].includes(format);
  const finishGroup=end=>{
    if((format!=="whiteboard" && !sharedCamera) || end-groupStart<2)return;
    const count=end-groupStart;
    for(let i=groupStart;i<end;i++)scenes[i][sharedCamera?"cameraRange":"boardRange"]={
      source:groupStart,...(sharedCamera?{direction:scenes[groupStart].direction}:{}),from:(i-groupStart)/count,to:(i-groupStart+1)/count,
    };
  };
  for(const [i,scene] of scenes.entries()){
    if (format === "whiteboard" && continueWhiteboard && !scene.image && !scene.saved) delete scene.boardRange;
    const beat=scene.direction, prev=scenes[i-1]?.direction;
    let kind=beat?.boundary ?? "camera_cut";
    if(!prev || !beat || (prev.location!==beat.location && kind!=="time_passage"))kind="new_scene";
    if(kind==="same_shot" && !sharedCamera && format!=="whiteboard" && !scene.dataBeat?.carry_forward)kind="camera_cut";
    if (kind === "same_shot" && prev?.subject !== beat?.subject && !(format === "whiteboard" && continueWhiteboard)) kind = "camera_cut";
    // A related beat can add a different subject. Keep pages readable and the
    // generated illustration bounded to three side-by-side concepts.
    if (format === "whiteboard" && continueWhiteboard && kind === "same_shot" && i - groupStart >= 3) kind = "camera_cut";
    if (format === "whiteboard" && continueWhiteboard && i && scene.boardContinue !== undefined) {
      kind = scene.boardContinue === true && i - groupStart < 3 ? "same_shot" : "new_scene";
    }
    if(kind!=="same_shot"){
      finishGroup(i);
      groupStart=i;
      if(kind!=="camera_cut"){sceneNumber++;shotNumber=0;}
      shotNumber++;
    }
    let effect="cut", seconds=0;
    if(kind==="same_shot")effect="none";
    if(i && kind==="time_passage" && ["illustrated","silhouette","papercut"].includes(format)){
      effect=format==="papercut"?"paper_wipe":"dissolve";
      seconds=format==="illustrated"?.5:.4;
    }
    if (i && format === "whiteboard" && kind !== "same_shot") {
      if (scene.edit?.kind === kind && isWhiteboardTransition(scene.edit.effect) && Number.isFinite(scene.edit.seconds)) {
        // Resuming a paid render keeps the transition and duration already saved.
        ({ effect, seconds } = scene.edit);
      } else if (transitionMode === null) {
        const legacy = kind === "time_passage" ? "board_pan" : kind === "new_scene" ? "board_erase" : "cut";
        effect = isWhiteboardTransition(scene.boardTransition) ? scene.boardTransition : legacy;
        seconds = effect === "board_erase" ? 1.1 : effect === "board_pan" ? .65 : whiteboardTransitionSeconds(effect);
      } else {
        const requested = isWhiteboardTransition(transitionMode) ? transitionMode : scene.boardTransition;
        effect = pickWhiteboardTransition(i, kind, requested, previousEffect);
        seconds = whiteboardTransitionSeconds(effect);
      }
      previousEffect = effect;
    }
    scene.edit={scene:sceneNumber,shot:shotNumber,clip:i+1,kind,effect,seconds};
  }
  finishGroup(scenes.length);
}

export function boardDescription(scenes,index, continueWhiteboard = false) {
  const range=scenes[index].boardRange;
  const foreground = whiteboardForeground(scenes[index].prompt);
  if (range && range.source !== index) return foreground;
  const layout = scene => (scene.boardCues ?? []).map(({ subject, focus: [x, y] }) => {
    const r = scene.boardRange;
    const horizontal = r ? r.from + x * (r.to - r.from) : x;
    return `${subject.slice(0, 75)} at ${Math.round(horizontal * 100)}% across and ${Math.round(y * 100)}% down`;
  });
  const membersForLayout = range ? scenes.slice(index).filter(scene => scene.boardRange?.source === index) : [scenes[index]];
  const islands = membersForLayout.flatMap(layout);
  const placements = islands.length ? " Keep these independent ink islands separated by white space: " + islands.join("; ") + "." : "";
  if (!range) return placements ? placements.trimStart() + " " + foreground : foreground;
  if (continueWhiteboard) {
    const briefs = membersForLayout.map((beat, i) => {
      const left = Math.round(100 * beat.boardRange.from), right = Math.round(100 * beat.boardRange.to);
      return `Concept ${i + 1}, confined to ${left}–${right}% of the canvas width: ${whiteboardForeground(beat.prompt).slice(0, 300)}`;
    });
    return "One continuous whiteboard sheet, with no dividers between concepts or lettering. Leave generous white gaps between these ordered concept groups: " +
      briefs.join("; ") + "." + placements;
  }
  return "One coherent whiteboard. Draw these distinct components from left to right in this order: "+
    membersForLayout.map((s,i)=>(i+1)+". "+(s.boardCues?.map(cue => cue.subject).join(", ") || s.label)).join("; ")+"."+placements+" "+foreground;
}

export function previousPlate(scenes,index) {
  const scene=scenes[index],prev=scenes[index-1];
  const effect = scene.edit?.effect;
  if (!prev?.image || !(paintsWhiteboardTransition(effect) || effect === "paper_wipe" || effect === "dissolve")) return undefined;
  return {image:prev.cameraRange ? prev.image : prev.endImage ?? prev.image,direction:prev.cameraRange?.direction ?? prev.direction,...(prev.boardRange ? {boardRange:prev.boardRange} : {})};
}

// Each render (and retake) receives the same page headings, including the
// words that were already written in a prior narration beat.
export function whiteboardPageHeadings(scenes, index) {
  const range = scenes[index]?.boardRange;
  const members = range ? scenes.filter(scene => scene.boardRange?.source === range.source) : [scenes[index]];
  return members.filter(Boolean).map(scene => ({
    text: String(scene.typography?.text ?? scene.label ?? "").trim().slice(0, 64),
    from: scene.boardRange?.from ?? 0,
    to: scene.boardRange?.to ?? 1,
  }));
}
