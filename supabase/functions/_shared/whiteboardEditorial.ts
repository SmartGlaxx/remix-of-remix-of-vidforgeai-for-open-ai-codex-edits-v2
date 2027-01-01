// Allocate roughly 80% of the whole film, independent of chapter or batch size.
export function whiteboardPeopleSlots(start: number, count: number, total: number) {
  const people = Math.max(Math.ceil(total * .7), Math.round(total * .8));
  const pace = (scene: number) => Math.round(scene * (people - 1) / Math.max(1, total - 1));
  return Array.from({ length: count }, (_, index) => {
    const scene = start + index;
    return scene === 0 || pace(scene) > pace(scene - 1);
  });
}

export const whiteboardNarrationDirection = "Write for a person who wants to understand why this matters in their life. Carry one recurring human perspective through the explanation. Let that person make a concrete choice, test an assumption, or experience a consequence. Explain the underlying cause and a meaningful trade-off or limit where relevant. Earn a specific insight the audience can apply. Simple language is welcome; generic advice, empty inspiration, and a list of facts or props are insufficient. Treat an invented example as an illustration and never invent factual claims.";
