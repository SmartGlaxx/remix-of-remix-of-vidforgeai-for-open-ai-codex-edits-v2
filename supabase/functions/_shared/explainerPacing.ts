// Intervals are creative guidance inside a narrated beat. A clip boundary never
// obliges the editor to change camera or purchase another illustration.
export const visualIntervals = {
  character:[5,15], illustrated:[4,8], whiteboard:[5,15], comic:[3,7],
  silhouette:[4,10], papercut:[4,10], motiongraphics:[3,6], data:[5,15],
  kinetic:[2,4], maps:[5,15], scientific:[5,20], parallax:[4,10],
  framebyframe:[5,15], animation3d:[5,15], stopmotion:[5,15], rotoscoping:[5,15],
} as const;

const modes = {very_fast:[1,3],fast:[3,5],balanced:[5,8],relaxed:[8,12],cinematic:[10,20]} as const;
export function pacingBrief(format:keyof typeof visualIntervals, mode:unknown) {
  const [min,max]=typeof mode==="string" && Object.prototype.hasOwnProperty.call(modes,mode)
    ? modes[mode as keyof typeof modes] : visualIntervals[format];
  return `Aim for meaningful visual changes around ${min}–${max} seconds, flexibly. A change may happen within one drawing, camera view or performance. Hold until the spoken thought or action resolves. Keep numbers, words and diagrams readable. Set direction.boundary to same_shot, camera_cut, new_scene or time_passage based on the narrative. For consecutive same_shot whiteboard beats compose one shared board with subjects in narration order. Use camera_cut for a new angle in the same place. Reserve time_passage for real elapsed story time. Carry earlier decisions forward across planning batches.`;
}
