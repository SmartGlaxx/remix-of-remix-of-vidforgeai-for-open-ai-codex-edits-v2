// The owner's curated gallery, in display order. Every entry has approved sample artwork.
export const characterImageStyles = [
  { id: "cinematic", name: "Cinematic photorealism", direction: "Live-action feature-film lighting, natural anatomy, lens depth and rich tonal contrast." },
  { id: "stylized-3d", name: "Stylized 3D cartoon", direction: "Sculpted rounded shapes, expressive facial proportions and soft animated-feature lighting." },
  { id: "photoreal-3d", name: "Photorealistic 3D", direction: "Physically based CGI with lifelike proportions, rendered fabric and realistic reflections." },
  { id: "clay", name: "Clay stop-motion", direction: "Photographed plasticine puppets and miniature sets with sculpted shapes and visible impressions." },
  { id: "felt", name: "Felt puppet", direction: "Handmade fabric puppets with visible wool fibers, seams and soft stitch details." },
  { id: "anime", name: "Anime", direction: "Precise Japanese animation linework, expressive eyes, sharp cel shadows and atmospheric backgrounds." },
  { id: "film-35mm", name: "Vintage 35 mm film", direction: "Analog film grain, soft highlight bloom, faded warm color and lifted blacks." },
  { id: "cel", name: "Hand-drawn cel animation", direction: "Organic contour lines, painted backgrounds and defined, limited-tone cel shading." },
  { id: "documentary", name: "Documentary realism", direction: "Candid natural-light photography, realistic skin and everyday textures, restrained color grading." },
  { id: "gouache", name: "Gouache illustration", direction: "Opaque matte pigment, broad layered brushstrokes and hand-painted edges." },
  { id: "watercolor", name: "Watercolor storybook", direction: "Transparent pigment washes, soft edges and luminous highlights on textured paper." },
  { id: "comic-ink", name: "Comic-book ink", direction: "Heavy ink contours, halftone dots and punchy colors in one illustration." },
  { id: "action-cartoon", name: "Saturday-morning action cartoon", direction: "Angular faces, bold tapered outlines and strong, graphic blocks of shadow." },
  { id: "ligne-claire", name: "Ligne claire (clear-line comics)", direction: "Uniform fine contours, precise perspective and flat restrained color." },
  { id: "rotoscope", name: "Rotoscope traced", direction: "Contours traced over live-action forms, with natural proportions and weight, flattened colors and slightly uneven hand-traced edges." },
  { id: "manga", name: "Manga screentone", direction: "Black-and-white linework, crisp negative space and patterned screentone shading." },
  { id: "silhouette", name: "Black silhouette", direction: "Opaque black figures, clearly readable outer contours and open negative space with no interior facial detail." },
  { id: "vector", name: "Flat vector cartoon", direction: "Clean geometric shapes, simple facial marks, flat color and minimal texture." },
  { id: "ink-wash", name: "Brush and ink wash", direction: "Flowing brush lines, dilute ink pools, spare tonal modeling and open space." },
  { id: "caricature", name: "Editorial caricature", direction: "Expressively exaggerated facial features, loose brush outlines and lively proportions." },
  { id: "chibi", name: "Chibi", direction: "Oversized head, very small body, stubby limbs and playful expressive shapes." },
  { id: "charcoal", name: "Charcoal drawing", direction: "Powdery shadows, deep blacks, scraped highlights and smoky tonal transitions." },
  { id: "colored-pencil", name: "Colored pencil", direction: "Layered colored pencil marks and textured crosshatching on toothy paper." },
  { id: "graphite", name: "Graphite pencil", direction: "Monochrome graphite, fine hatching and visible pencil marks on ivory paper." },
  { id: "chalk-pastel", name: "Chalk pastel", direction: "Velvety powdered color, visible chalk marks and softly blended tones." },
  { id: "linocut", name: "Linocut print", direction: "Bold carved shapes, rough printed ink edges and a limited print palette." },
  { id: "rubber-hose", name: "Rubber-hose cartoon", direction: "Vintage black-and-white cartoon, bendable limbs, pie-cut eyes and exaggerated inky shapes." },
] as const;

// Retire these from the picker without breaking existing drafts or their saved style references.
const legacyCharacterImageStyles = [
  { id: "low-poly", name: "Low-poly 3D", direction: "Visible polygon facets, angular silhouettes, flat shading and simplified geometric sets." },
  { id: "shadow-puppet", name: "Shadow-puppet theatre", direction: "Hinged puppet shapes and soft shadows on an amber backlit screen. Extend the artwork to every edge." },
  { id: "paper-cutout", name: "Paper cutout", direction: "Layered cut-paper shapes, visible fibers and crisp physical edges with subtle cast shadows." },
  { id: "pixel-art", name: "16-bit pixel art", direction: "Crisp square pixel clusters, hard edges and a limited 16-bit game palette." },
] as const;

export const characterImageStyleGroups = [
  { label: "Choose one style for the whole film", styles: characterImageStyles },
] as const;

export const availableCharacterImageStyles = [...characterImageStyles, ...legacyCharacterImageStyles];

export type CharacterImageStyle = typeof characterImageStyles[number] | typeof legacyCharacterImageStyles[number];
export type CharacterImageStyleId = CharacterImageStyle["id"];

export function characterImageStyle(id: unknown): CharacterImageStyle | undefined {
  return availableCharacterImageStyles.find(style => style.id === id);
}

// Stick Figures has its own entry because the silhouette, palette and cast are configured independently.
export const stickFigureStyle = {
  id: "stick-figure",
  name: "Stick Figures",
  direction: "Expressive two-dimensional stick figure animation with simplified geometry.",
} as const;
