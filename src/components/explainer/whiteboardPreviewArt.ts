const images = import.meta.glob<string>("../../assets/whiteboard-styles/*.webp", { eager: true, import: "default", query: "?url" });

export const whiteboardPreviewArt = Object.fromEntries(Object.entries(images).map(([path, url]) =>
  [path.split("/").at(-1)!.replace(/\.webp$/, ""), url]));
