import { useContext } from "react";
import { QueryClient, QueryClientContext, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { VideoRecord } from "@/components/explainer/projectVideo";

export const previewQueryKey = ["project-preview-media"] as const;
const PREVIEW_TTL = 3600;
const privateBuckets = ["film-media", "character-inputs"] as const;
type PrivateBucket = typeof privateBuckets[number];
type PreviewKind = "project" | "export" | "character";
export type PreviewRow = { kind: string; id: string; scene: string | null; scene_bucket: string | null; poster: string | null; video: string | null };
export type PreviewCandidate = { kind: "image" | "video"; url: string };
type StorageRef = { bucket: PrivateBucket; path: string };
type PreviewRef = { kind: PreviewCandidate["kind"]; source: string | StorageRef };
const sharedCache = new QueryClient();
const storageOrigin = (() => {
  try { return new URL(import.meta.env.VITE_SUPABASE_URL).origin; } catch { return ""; }
})();
const isPrivate = (bucket: string | null): bucket is PrivateBucket => privateBuckets.some(item => item === bucket);
const ownsPath = (path: string, owner: string) => path.startsWith(owner + "/") && !path.split("/").some(segment => !segment || segment === "." || segment === "..");
const referenceKey = (ref: StorageRef) => ref.bucket + "/" + ref.path;

function normalizeSource(value: string | null, bucket: string | null, owner: string, kind: PreviewCandidate["kind"]): string | StorageRef | undefined {
  const text = value?.trim();
  if (!text) return;
  if (kind === "image" && /^data:image\/(?:png|jpeg|webp|avif);base64,[a-z0-9+/=]+$/i.test(text)) return text;
  if (!/^[a-z][a-z\d+.-]*:/i.test(text)) {
    return isPrivate(bucket) && ownsPath(text, owner) ? { bucket, path: text } : undefined;
  }
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || url.username || url.password) return;
    const storage = url.pathname.match(/^\/storage\/v1\/(?:object|render\/image)\/(public|sign|authenticated)\/([^/]+)\/(.+)$/);
    if (storage) {
      const [, access, sourceBucket, encoded] = storage;
      const path = decodeURIComponent(encoded);
      if (isPrivate(sourceBucket)) {
        if (!ownsPath(path, owner) || storageOrigin && url.origin !== storageOrigin) return;
        return { bucket: sourceBucket, path };
      }
      if (access !== "public") return;
    }
    return url.href;
  } catch { return; }
}

export function previewReferences(row: PreviewRow, owner: string): PreviewRef[] {
  const sources: [PreviewCandidate["kind"], string | null, string | null][] = [
    ["image", row.scene, row.scene_bucket], ["image", row.poster, "film-media"], ["video", row.video, "film-media"],
  ];
  return sources.flatMap(([kind, value, bucket]) => {
    const source = normalizeSource(value, bucket, owner, kind);
    return source ? [{ kind, source }] : [];
  });
}

export function previewCandidates(refs: PreviewRef[], signed: Record<string, string>): PreviewCandidate[] {
  return refs.flatMap(({ kind, source }) => {
    const url = typeof source === "string" ? source : signed[referenceKey(source)];
    return url ? [{ kind, url }] : [];
  });
}

export function exportPreview(video: Pick<VideoRecord, "id" | "scenes" | "output_path" | "thumbnail_path">): PreviewRow {
  const image = (video.scenes ?? []).map(scene => scene.image || scene.image_url).find(value => typeof value === "string" && value.trim());
  return { kind: "export", id: video.id, scene: image ?? null, scene_bucket: "film-media", poster: video.thumbnail_path ?? null, video: video.output_path };
}

function batches<T>(values: T[], max = 100) {
  return Array.from({ length: Math.ceil(values.length / max) }, (_, i) => values.slice(i * max, (i + 1) * max));
}

export function useProjectThumbnails(owner: string | undefined, kind: PreviewKind, ids: string[], provided?: PreviewRow[]) {
  const queryClient = useContext(QueryClientContext) ?? sharedCache;
  const sorted = [...new Set(ids)].sort();
  const metadata = useQuery({
    queryKey: [...previewQueryKey, owner, kind, sorted],
    enabled: !!owner && sorted.length > 0 && !provided && typeof supabase.rpc === "function",
    queryFn: async () => {
      const key = kind === "project" ? "project_ids" : kind === "export" ? "export_ids" : "character_ids";
      const results = await Promise.all(batches(sorted).map(async group => {
        // Typed here because the generated database types only learn this function once its migration is applied.
        const { data, error } = await (supabase as unknown as { rpc(name: string, args: Record<string, string[]>): PromiseLike<{ data: PreviewRow[] | null; error: { message: string } | null }> })
          .rpc("project_preview_media", { [key]: group });
        if (error) throw new Error(error.message);
        return data ?? [];
      }));
      return results.flat();
    },
    staleTime: 8_000, refetchOnMount: "always", refetchInterval: 12_000, retry: false,
  }, queryClient);
  const references = Object.fromEntries((provided ?? metadata.data ?? [])
    .filter(row => row.kind === kind)
    .map(row => [row.id, owner ? previewReferences(row, owner) : []]));
  const needed = new Map(Object.values(references).flatMap(refs => refs.flatMap(({ source }) =>
    typeof source === "string" ? [] : [[referenceKey(source), source] as const])));
  const keys = [...needed.keys()].sort();
  const signed = useQuery({
    queryKey: ["signed-project-previews", owner, keys],
    enabled: !!owner && keys.length > 0,
    queryFn: async () => {
      const entries = await Promise.all(privateBuckets.flatMap(bucket =>
        batches(keys.flatMap(key => {
          const ref = needed.get(key);
          return ref?.bucket === bucket ? [ref.path] : [];
        })).map(async paths => {
          const storage = supabase.storage?.from(bucket);
          if (!storage || typeof storage.createSignedUrls !== "function") return [];
          try {
            const { data } = await storage.createSignedUrls(paths, PREVIEW_TTL);
            return (data ?? []).flatMap(item => item.path && item.signedUrl ? [[referenceKey({ bucket, path: item.path }), item.signedUrl]] : []);
          } catch { return []; }
        }),
      ));
      return Object.fromEntries(entries.flat()) as Record<string, string>;
    },
    staleTime: query => Object.keys(query.state.data ?? {}).length === keys.length ? 40 * 60_000 : 30_000,
    refetchInterval: query => Object.keys(query.state.data ?? {}).length === keys.length ? 45 * 60_000 : 60_000,
    retry: false,
  }, queryClient);
  return Object.fromEntries(Object.entries(references).map(([id, refs]) => [id, previewCandidates(refs, signed.data ?? {})]));
}
