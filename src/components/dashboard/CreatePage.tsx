import { animationVideoTypes } from "../../../supabase/functions/_shared/animationVideoTypes";
import { Link, useSearchParams } from "react-router-dom";
import { Clapperboard, Film, Play, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import NewProjectButton from "@/components/projects/NewProjectButton";
import { formats, type ExplainerType } from "@/components/explainer/explainerTypes";
import { typeArtwork as artwork, directorArtwork, explainerArtwork } from "@/components/projects/projectArt";

const filters = ["All types", "Story", "Educate"] as const;
const storyTypes = new Set(["character", "stick-figure", "illustrated", "comic", "silhouette", "papercut", "parallax", ...Object.keys(animationVideoTypes)]);

export default function CreatePage() {
  const [params, setParams] = useSearchParams();
  const filter = filters.find(item => item === params.get("category")) ?? "All types";
  const cards = [
    { id: "director" as const, name: "Short Film", description: "Scenes, dialogue, and cinematic shots.", category: "Story", image: directorArtwork, Icon: Clapperboard },
    { id: "explainer" as const, name: "Explainer", description: "Narration-led visuals and clear ideas.", category: "Educate", image: explainerArtwork, Icon: Film },
    ...(Object.keys(formats) as ExplainerType[]).map(id => {
      const [Icon, name, description] = formats[id];
      return { id, name: id === "character" ? "Animation" : name, description,
        category: storyTypes.has(id) ? "Story" : "Educate", image: artwork[id], Icon };
    }),
  ].filter(card => filter === "All types" || card.category === filter);

  const chosenTitle = (params.get("title") ?? "").trim();

  return <div className="create-page">
    {chosenTitle && <p role="status" className="ws-note mb-3">Starting a video titled <strong className="text-foreground">“{chosenTitle}”</strong>. Choose a video type below and the title is filled in for you.</p>}
    <section className="create-hero" aria-labelledby="create-heading">
      <img src={directorArtwork} alt="A traveler in a misty cedar forest" />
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
      {cards.map(({ id, name, description, image, Icon }) => <NewProjectButton key={id} label={`Create ${name}`} className="create-type-card"
        initialCategory={id === "director" ? "director" : "explainer"}
        initialType={id === "director" || id === "explainer" ? undefined : id}>
        <span className="create-type-art"><img src={image} alt="" loading="lazy" decoding="async" width={420} height={280} /><span className="create-type-icon"><Icon size={16} /></span></span>
        <span className="create-type-body"><span className="flex items-center justify-between gap-2"><strong>{name}</strong><Plus size={15} className="shrink-0 text-muted-foreground" /></span><span className="create-type-description">{description}</span></span>
      </NewProjectButton>)}
    </div>
    <p className="mt-5 text-xs text-muted-foreground">Choose your video type before creating a project. Resume your work anytime from Projects.</p>
  </div>;
}