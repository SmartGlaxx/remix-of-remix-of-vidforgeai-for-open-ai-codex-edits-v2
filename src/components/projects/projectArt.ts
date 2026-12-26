import { projectVideoType } from "@/components/explainer/explainerTypes";

const images = import.meta.glob<string>("../../assets/create/video-types/*.webp", { eager: true, import: "default", query: "?url" });

/** Distinct poster artwork, shared by Create and projects that are still waiting for a frame. */
export const typeArtwork = Object.fromEntries(Object.entries(images).map(([path, url]) =>
  [path.split("/").at(-1)!.replace(/\.webp$/, ""), url]));
export const directorArtwork = typeArtwork.director;
export const explainerArtwork = typeArtwork.explainer;
export function projectArtwork(project: { category: string; project_type: string | null }) {
  const type = projectVideoType(project.project_type);
  return project.category === "director" ? directorArtwork : (type && typeArtwork[type]) || explainerArtwork;
}
