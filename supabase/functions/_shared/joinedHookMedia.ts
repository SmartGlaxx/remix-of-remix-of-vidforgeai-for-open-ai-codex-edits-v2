export function joinedFilmUrl(value: unknown): string | undefined {
  for (let depth = 0; depth < 4 && value && typeof value === "object"; depth++) {
    const shape = value as Record<string, unknown>;
    if (shape.error) return;
    const candidate = shape.final_video_url ?? shape.video_url ?? shape.url;
    if (typeof candidate === "string" && candidate.length < 3500) {
      try {
        const url = new URL(candidate);
        if (url.protocol === "https:" && !url.username && !url.password && !url.port) return url.href;
      } catch { return; }
    }
    value = shape.output;
  }
}

export function canDownloadJoinedFilm(url: string, publicHost?: string) {
  const accepted = joinedFilmUrl({ url });
  if (!accepted) return false;
  const { hostname } = new URL(accepted);
  return hostname === "ipfs.filebase.io" || hostname.endsWith(".s3.filebase.com") ||
    hostname.endsWith(".r2.dev") || (Boolean(publicHost) && hostname === publicHost?.trim().toLowerCase());
}
