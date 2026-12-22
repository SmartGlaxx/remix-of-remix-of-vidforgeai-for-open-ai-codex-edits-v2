import forest from "@/assets/create/reference-0.asset.json";
import city from "@/assets/create/reference-1.asset.json";
import science from "@/assets/create/reference-2.asset.json";
import coast from "@/assets/create/reference-4.asset.json";
import animation from "@/assets/create/reference-10.asset.json";
import whiteboard from "@/assets/create/reference-11.asset.json";
import data from "@/assets/create/reference-15.asset.json";
import illustration from "@/assets/create/reference-17.asset.json";

/** Poster artwork for each video type, shared by Create and the video library. */
export const typeArtwork: Record<string, string> = {
  character: animation.url, "stick-figure": whiteboard.url, illustrated: illustration.url,
  whiteboard: whiteboard.url, comic: animation.url, silhouette: forest.url,
  papercut: illustration.url, motiongraphics: city.url, data: data.url,
  kinetic: city.url, maps: coast.url, scientific: science.url, parallax: coast.url,
};
export const directorArtwork = forest.url;
export const explainerArtwork = city.url;
export function projectArtwork(project: { category: string; project_type: string | null }) {
  return project.category === "director" ? directorArtwork : (project.project_type && typeArtwork[project.project_type]) || explainerArtwork;
}
