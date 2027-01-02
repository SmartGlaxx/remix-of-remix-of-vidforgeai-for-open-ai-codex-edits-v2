// Allocate roughly 80% of the whole film, independent of chapter or batch size.
export function whiteboardPeopleSlots(start: number, count: number, total: number) {
  const people = Math.max(Math.ceil(total * .7), Math.round(total * .8));
  const pace = (scene: number) => Math.round(scene * (people - 1) / Math.max(1, total - 1));
  return Array.from({ length: count }, (_, index) => {
    const scene = start + index;
    return scene === 0 || pace(scene) > pace(scene - 1);
  });
}
