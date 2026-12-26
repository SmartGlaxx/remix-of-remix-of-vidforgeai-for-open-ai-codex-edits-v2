import { Image, PenTool, Drama, PanelsTopLeft, Film, Eclipse, Layers, Shapes, ChartColumn, Type, MapPinned, Microscope, Mountain } from "lucide-react";

/** Every explainer type: icon, name and one-line description. */
export const formats = {
  character: [Drama,"Character Animation","Bring a recurring host to life."],
  "stick-figure": [Shapes,"Stick Figures","Animate expressive stick figures with a recurring cast."],
  illustrated: [Image,"Illustrated Stories","Narrate a sequence of illustrations."],
  whiteboard: [PenTool,"Whiteboard / Hand Reveal","Reveal each idea stroke by stroke."],
  comic: [PanelsTopLeft,"Motion Comics","Tell your story in moving panels."],
  silhouette: [Eclipse,"Silhouette Animation","Stage shadow figures against a vivid sky."],
  papercut: [Layers,"Paper Cutout","Build scenes from layers of textured paper."],
  motiongraphics: [Shapes,"Motion Graphics","Animate icons and diagrams around one idea."],
  data: [ChartColumn,"Data Animation","Bring narrated numbers into view."],
  kinetic: [Type,"Kinetic Typography","Choreograph words to the voice."],
  maps: [MapPinned,"Maps and Timelines","Trace places, journeys, and dated events."],
  scientific: [Microscope,"Scientific and Technical","Reveal how a system works, part by part."],
  parallax: [Mountain,"2.5D Parallax","Move through layered illustrated scenes."],
} as const;
export type ExplainerType = keyof typeof formats;
export const explainerTypeName = (id: string) => (formats as Record<string, readonly [unknown, string, string]>)[id]?.[1] ?? "Explainer";
