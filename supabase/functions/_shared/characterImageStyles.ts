export const characterImageStyleGroups = [
  { label: "Realistic and 3D", styles: [
    { id: "cinematic", name: "Cinematic photorealism", direction: "Live-action feature-film lighting, natural anatomy, lens depth and rich tonal contrast." },
    { id: "documentary", name: "Documentary realism", direction: "Candid natural-light photography, realistic skin and everyday textures, restrained color grading." },
    { id: "film-35mm", name: "Vintage 35 mm film", direction: "Analog film grain, soft highlight bloom, faded warm color and lifted blacks." },
    { id: "photoreal-3d", name: "Photorealistic 3D", direction: "Physically based CGI with lifelike proportions, rendered fabric and realistic reflections." },
    { id: "stylized-3d", name: "Stylized 3D cartoon", direction: "Sculpted rounded shapes, expressive facial proportions and soft animated-feature lighting." },
    { id: "low-poly", name: "Low-poly 3D", direction: "Visible polygon facets, angular silhouettes, flat shading and simplified geometric sets." },
  ] },
  { label: "2D cartoons", styles: [
    { id: "vector", name: "Flat vector cartoon", direction: "Clean geometric shapes, simple facial marks, flat color and minimal texture." },
    { id: "cel", name: "Hand-drawn cel animation", direction: "Organic contour lines, painted backgrounds and defined, limited-tone cel shading." },
    { id: "rubber-hose", name: "Rubber-hose cartoon", direction: "Vintage black-and-white cartoon, bendable limbs, pie-cut eyes and exaggerated inky shapes." },
    { id: "anime", name: "Anime", direction: "Precise Japanese animation linework, expressive eyes, sharp cel shadows and atmospheric backgrounds." },
    { id: "chibi", name: "Chibi", direction: "Oversized head, very small body, stubby limbs and playful expressive shapes." },
    { id: "action-cartoon", name: "Saturday-morning action cartoon", direction: "Angular faces, bold tapered outlines and strong, graphic blocks of shadow." },
  ] },
  { label: "Comics and storybook", styles: [
    { id: "comic-ink", name: "Comic-book ink", direction: "Heavy ink contours, halftone dots and punchy colors in one illustration." },
    { id: "ligne-claire", name: "Ligne claire", direction: "Uniform fine contours, precise perspective and flat restrained color." },
    { id: "manga", name: "Manga screentone", direction: "Black-and-white linework, crisp negative space and patterned screentone shading." },
    { id: "caricature", name: "Editorial caricature", direction: "Expressively exaggerated facial features, loose brush outlines and lively proportions." },
    { id: "watercolor", name: "Watercolor storybook", direction: "Transparent pigment washes, soft edges and luminous highlights on textured paper." },
    { id: "gouache", name: "Gouache illustration", direction: "Opaque matte pigment, broad layered brushstrokes and hand-painted edges." },
  ] },
  { label: "Drawing and printmaking", styles: [
    { id: "graphite", name: "Graphite pencil", direction: "Monochrome graphite, fine hatching and visible pencil marks on ivory paper." },
    { id: "charcoal", name: "Charcoal drawing", direction: "Powdery shadows, deep blacks, scraped highlights and smoky tonal transitions." },
    { id: "colored-pencil", name: "Colored pencil", direction: "Layered colored pencil marks and textured crosshatching on toothy paper." },
    { id: "ink-wash", name: "Brush and ink wash", direction: "Flowing brush lines, dilute ink pools, spare tonal modeling and open space." },
    { id: "chalk-pastel", name: "Chalk pastel", direction: "Velvety powdered color, visible chalk marks and softly blended tones." },
    { id: "linocut", name: "Linocut print", direction: "Bold carved shapes, rough printed ink edges and a limited print palette." },
  ] },
  { label: "Silhouettes, tactile and pixel art", styles: [
    { id: "silhouette", name: "Black silhouette", direction: "Opaque black figures, clearly readable outer contours and open negative space with no interior facial detail." },
    { id: "shadow-puppet", name: "Shadow-puppet theatre", direction: "Hinged puppet shapes and soft shadows on an amber backlit screen. Extend the artwork to every edge." },
    { id: "paper-cutout", name: "Paper cutout", direction: "Layered cut-paper shapes, visible fibers and crisp physical edges with subtle cast shadows." },
    { id: "clay", name: "Clay stop-motion", direction: "Photographed plasticine puppets and miniature sets with sculpted shapes and visible impressions." },
    { id: "felt", name: "Felt puppet", direction: "Handmade fabric puppets with visible wool fibers, seams and soft stitch details." },
    { id: "pixel-art", name: "16-bit pixel art", direction: "Crisp square pixel clusters, hard edges and a limited 16-bit game palette." },
  ] },
] as const;

export type CharacterImageStyle = typeof characterImageStyleGroups[number]["styles"][number];
export type CharacterImageStyleId = CharacterImageStyle["id"];

export function characterImageStyle(id: unknown) {
  for (const group of characterImageStyleGroups) {
    const style = group.styles.find(item => item.id === id);
    if (style) return style;
  }
}
