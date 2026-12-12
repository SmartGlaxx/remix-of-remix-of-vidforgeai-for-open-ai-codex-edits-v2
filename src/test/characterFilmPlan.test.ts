import {expect,it} from "vitest";
import {filmPresets,planCharacterFilm,stitchInputs} from "../../supabase/functions/_shared/characterFilmPlan";

it("covers every supported duration with ordered, stitchable chapters and no padded paid footage",()=>{
  for(let seconds=20;seconds<=1800;seconds++){
    const film=planCharacterFilm(seconds);
    const shots=film.chapters.flatMap(c=>c.shots);
    if(shots.some((s,i)=>s.index!==i || s.start!==10*i || s.duration<1 || s.duration>10)
      || shots.reduce((t,s)=>t+s.duration,0)!==seconds
      || film.chapters.some(c=>c.shots.length<2 || c.shots.length>12)) throw Error("Invalid plan at "+seconds);
  }
  expect(planCharacterFilm(31).chapters[0].shots.at(-1)?.duration).toBe(1);
  expect(planCharacterFilm(1800)).toMatchObject({shotCount:180,estimatedUsd:14.4});
  expect(planCharacterFilm(600).estimatedUsd).toBe(4.8);
  for(const invalid of [0,19,20.5,1801,NaN]) expect(()=>planCharacterFilm(invalid)).toThrow();
});
it("assembles in story order after out-of-order completion and refuses missing clips",()=>{
  const saved=new Map([[7,"https://example.com/b"],[6,"https://example.com/a"]]);
  expect(stitchInputs([7,6],saved)).toEqual([{url:saved.get(6),shot_index:0},{url:saved.get(7),shot_index:1}]);
  expect(()=>stitchInputs([6,8],saved)).toThrow();
});

it("uses separate 30-second assemblies and matching draft shots only for chained films", async () => {
  const { assemblies, draftDirections } = await import("../../supabase/functions/_shared/filmWorkflow");
  expect(assemblies(60)).toHaveLength(1);
  expect(assemblies(60, true).map(c => c.indices)).toEqual([[0, 1, 2], [3, 4, 5]]);
  for (const seconds of [20, 21, 29, 30, 31, 59, 60, 61, 90, 1800]) {
    const shots = draftDirections("An example story.", seconds, "", true);
    const chapters = assemblies(seconds, true);
    expect(chapters).toHaveLength(Math.ceil(seconds / 30));
    for (const [i, chapter] of chapters.entries()) {
      const group = shots.filter(shot => shot.chapter === i);
      expect(group.map(shot => shot.index)).toEqual(chapter.indices);
      expect(group.reduce((sum, shot) => sum + shot.duration, 0)).toBeLessThanOrEqual(30);
    }
    expect(shots.reduce((sum, shot) => sum + shot.duration, 0)).toBe(seconds);
  }
});

it("supports a 20-second film as two ten-second shots without padding",()=>{
  expect(filmPresets).toContain(20);
  for (const chained of [false, true]) {
    expect(planCharacterFilm(20, chained)).toMatchObject({seconds:20,shotCount:2,estimatedUsd:0.16});
    expect(planCharacterFilm(20, chained).chapters.map(c=>c.shots.map(s=>s.duration))).toEqual([[10,10]]);
  }
  expect(()=>planCharacterFilm(19)).toThrow();
});
