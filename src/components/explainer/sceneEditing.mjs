// Derive the edit once from all planned beats, independent of worker batch size.
export function arrangeScenes(scenes,format) {
  let sceneNumber=0,shotNumber=0,groupStart=0;
  const sharedCamera=["illustrated","silhouette","papercut"].includes(format);
  const finishGroup=end=>{
    if((format!=="whiteboard" && !sharedCamera) || end-groupStart<2)return;
    const count=end-groupStart;
    for(let i=groupStart;i<end;i++)scenes[i][sharedCamera?"cameraRange":"boardRange"]={
      source:groupStart,...(sharedCamera?{direction:scenes[groupStart].direction}:{}),from:(i-groupStart)/count,to:(i-groupStart+1)/count,
    };
  };
  for(const [i,scene] of scenes.entries()){
    const beat=scene.direction, prev=scenes[i-1]?.direction;
    let kind=beat?.boundary ?? "camera_cut";
    if(!prev || !beat || (prev.location!==beat.location && kind!=="time_passage"))kind="new_scene";
    if(kind==="same_shot" && !sharedCamera && format!=="whiteboard" && !scene.dataBeat?.carry_forward)kind="camera_cut";
    if(kind==="same_shot" && prev?.subject!==beat?.subject)kind="camera_cut";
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
    scene.edit={scene:sceneNumber,shot:shotNumber,clip:i+1,kind,effect,seconds};
  }
  finishGroup(scenes.length);
}

export function boardDescription(scenes,index) {
  const range=scenes[index].boardRange;
  if(!range || range.source!==index)return scenes[index].prompt;
  const members=scenes.slice(index).filter(s=>s.boardRange?.source===index);
  return "One coherent whiteboard. Draw these distinct components from left to right in this order: "+
    members.map((s,i)=>(i+1)+". "+(s.direction?.after || s.label)).join("; ")+". "+scenes[index].prompt;
}

export function previousPlate(scenes,index) {
  const scene=scenes[index],prev=scenes[index-1];
  if(!prev?.image || !["paper_wipe","dissolve"].includes(scene.edit?.effect))return undefined;
  return {image:prev.cameraRange ? prev.image : prev.endImage ?? prev.image,direction:prev.cameraRange?.direction ?? prev.direction};
}
