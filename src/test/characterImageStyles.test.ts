import { expect, it } from "vitest";
import { characterImageStyle, characterImageStyles } from "../../supabase/functions/_shared/characterImageStyles";
import { characterStyleSample } from "../../supabase/functions/_shared/characterImageStyleSamples";

it("shows exactly the owner's 27 styles in gallery order", () => {
  expect(characterImageStyles.map(style => style.name)).toEqual([
    "Cinematic photorealism", "Stylized 3D cartoon", "Photorealistic 3D", "Clay stop-motion", "Felt puppet", "Anime",
    "Vintage 35 mm film", "Hand-drawn cel animation", "Documentary realism", "Gouache illustration",
    "Watercolor storybook", "Comic-book ink", "Saturday-morning action cartoon", "Ligne claire (clear-line comics)",
    "Rotoscope traced", "Manga screentone", "Black silhouette", "Flat vector cartoon", "Brush and ink wash",
    "Editorial caricature", "Chibi", "Charcoal drawing", "Colored pencil",
    "Graphite pencil", "Chalk pastel", "Linocut print", "Rubber-hose cartoon",
  ]);
  for (const style of characterImageStyles) expect(characterStyleSample(style.id).length).toBeGreaterThan(100);
});

it("keeps retired preset IDs usable by existing drafts without adding them to the gallery", () => {
  expect(characterImageStyles).toHaveLength(27);
  expect(characterImageStyle("paper-cutout")?.name).toBe("Paper cutout");
  expect(characterImageStyles.map(style => style.id as string)).not.toContain("paper-cutout");
});
