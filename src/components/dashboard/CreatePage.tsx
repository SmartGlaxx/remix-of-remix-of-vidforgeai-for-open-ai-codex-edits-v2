import { Link, useSearchParams } from "react-router-dom";
import { Clapperboard, Film, Play, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import NewProjectButton from "@/components/projects/NewProjectButton";
import { formats } from "@/components/explainer/explainerTypes";
import forest from "@/assets/create/reference-0.asset.json";
import city from "@/assets/create/reference-1.asset.json";
import science from "@/assets/create/reference-2.asset.json";
import coast from "@/assets/create/reference-4.asset.json";
import animation from "@/assets/create/reference-10.asset.json";
import whiteboard from "@/assets/create/reference-11.asset.json";
import data from "@/assets/create/reference-15.asset.json";
import illustration from "@/assets/create/reference-17.asset.json";

const filters = ["All types", "Story", "Educate"] as const;
const artwork: Record<string, string> = {
  character: animation.url, "stick-figure": whiteboard.url, illustrated: illustration.url,
  whiteboard: whiteboard.url, comic: animation.url, silhouette: forest.url,
  papercut: illustration.url, motiongraphics: city.url, data: data.url,
  kinetic: city.url, maps: coast.url, scientific: science.url, parallax: coast.url,
};
const storyTypes = new Set(["character", "stick-figure", "illustrated", "comic", "silhouette", "papercut", "parallax"]);

export default function CreatePage() {
  const [params, setParams] = useSearchParams();
  const filter = filters.find(item => item === params.get("category")) ?? "All types";
  const cards = [
    { id: "director", name: "Short Film", description: "Scenes, dialogue, and cinematic shots.", category: "Story", image: forest.url, Icon: Clapperboard },
    { id: "explainer", name: "Explainer", description: "Narration-led visuals and clear ideas.", category: "Educate", image: city.url, Icon: Film },
    ...Object.entries(formats).map(([id, [Icon, name, description]]) => ({
      id, name: id === "character" ? "Animation" : name, description,
      category: storyTypes.has(id) ? "Story" : "Educate", image: artwork[id], Icon,
    })),
  ].filter(card => filter === "All types" || card.category === filter);

  return <div className="create-page">
    <section className="create-hero" aria-labelledby="create-heading">
      <img src={forest.url} alt="A traveler in a misty cedar forest" />
      <div className="create-hero-copy">
        <h2 id="create-heading">Create a video</h2>
        <p>Start with a video type. Take it from script to final cut in one workspace.</p>
        <div className="flex flex-wrap gap-2">
          <NewProjectButton label="New Video" />
          <Button asChild variant="outline" className="create-resume"><Link to="/dashboard/projects"><Play size={16} />Resume a video</Link></Button>
        </div>
      </div>
      <span className="create-image-credit">The Cedar Crossing</span>
    </section>
    <div className="create-type-heading">
      <h2>Choose a video type</h2>
      <div role="group" aria-label="Filter video types" className="flex flex-wrap gap-2">
        {filters.map(item => <Button key={item} size="sm" variant={item === filter ? "secondary" : "outline"} aria-pressed={item === filter}
          onClick={() => setParams(previous => { const next = new URLSearchParams(previous); if (item === "All types") next.delete("category"); else next.set("category", item); return next; })}>{item}</Button>)}
      </div>
    </div>
    <div className="create-type-grid">
      {cards.map(({ id, name, description, image, Icon }) => <NewProjectButton key={id} label={`Create ${name}`} className="create-type-card">
        <span className="create-type-art"><img src={image} alt="" loading="lazy" /><span className="create-type-icon"><Icon size={16} /></span></span>
        <span className="create-type-body"><span className="flex items-center justify-between gap-2"><strong>{name}</strong><Plus size={15} className="shrink-0 text-muted-foreground" /></span><span className="create-type-description">{description}</span></span>
      </NewProjectButton>)}
    </div>
    <p className="mt-5 text-xs text-muted-foreground">Each video is a saved project. Choose Director or Explainer when you start, then select your format inside the project.</p>
  </div>;
}