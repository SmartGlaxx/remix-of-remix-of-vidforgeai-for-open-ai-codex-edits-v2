import type { SpatialPose } from "./spatialChaining.ts";
import type { EventDirection } from "./automaticDirection.ts";

// Postgres JSONB can reorder keys. Compare every field and both ID sets without rounding.
export function assertSpatialBoundary(end: Record<string, SpatialPose>, start: Record<string, SpatialPose>) {
  const ids = Object.keys(end);
  if (!ids.length || ids.length !== Object.keys(start).length) throw new Error("Spatial roster changed at a continuation.");
  for (const id of ids) {
    const a = end[id], b = start[id];
    if (!b || a.x !== b.x || a.y !== b.y || a.depth !== b.depth || a.posture !== b.posture ||
      a.facing !== b.facing || a.visibility !== b.visibility || a.holder !== b.holder || a.hand !== b.hand)
      throw new Error("Spatial mismatch at a continuation for " + id);
  }
}

export function sameSpatialPose(a: SpatialPose, b: SpatialPose) {
  return a.x===b.x && a.y===b.y && a.depth===b.depth && a.posture===b.posture && a.facing===b.facing &&
    a.visibility===b.visibility && a.holder===b.holder && a.hand===b.hand;
}

export function sharesSpatialKeyframe(direction?: EventDirection) {
  if (!direction?.spatial || direction.chain?.camera_end !== direction.camera) return false;
  const { start_coordinates: start, end_coordinates: end } = direction.spatial;
  const ids = Object.keys(start);
  return ids.length > 0 && ids.length === Object.keys(end).length &&
    ids.every(id => end[id] && sameSpatialPose(start[id], end[id]));
}
