import { z } from "npm:zod@3";
import { narrationEmotions } from "./narrationEmotion.ts";
const joinDescriptions = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === "string") ? value.join("; ") : value;
const text = z.preprocess(joinDescriptions, z.string().trim().min(1).max(1800));
// Some planners describe the body and hands separately. Keep their labels when
// converting those descriptions into the text consumed by the storyboard.
function describePose(value: unknown, depth = 0): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (!value || typeof value !== "object" || depth >= 5) return undefined;
  const entries = Object.entries(value);
  if (!entries.length) return undefined;
  const descriptions: string[] = [];
  for (const [label, detail] of entries) {
    const description = describePose(detail, depth + 1);
    if (!description || !label.trim()) return undefined;
    descriptions.push(Array.isArray(value) ? description : label + ": " + description);
  }
  return descriptions.join("; ");
}
const pose = z.preprocess(value => describePose(value), z.string().min(1).max(1800));
const regionSchema = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });
export const movementLocationSchema = z.object({ localized_limb_or_prop: z.boolean(), region: regionSchema.nullable() });
const propContact = z.preprocess(joinDescriptions, z.string().trim().max(1800));
const propSchema = z.object({ id:text, position:text, owner:propContact, hand:propContact });

// Crowded images can list more entities than the plan needs; keep the first (foreground) ones instead of failing.
const capped = <T extends z.ZodTypeAny>(item: T, max: number, min = 0) =>
  z.preprocess(value => Array.isArray(value) ? value.slice(0, max) : value, z.array(item).min(min).max(max));
export const sceneSchema = z.object({
  id: z.string().min(1).max(80), layout: text, materials: text, lighting: text,
  cast: capped(z.object({ id: text, appearance: text, position: text, facing: text }), 8),
  props: capped(propSchema, 20),
  landmarks: capped(z.object({ id: text, position: text }), 20, 1),
});
const frameState = z.record(z.object({ position: text, holder: z.string().trim().max(160), visibility: z.enum(["visible", "occluded", "offscreen"]) }));
const frameChainPlan = z.object({
  camera_mode: z.enum(["static", "moving"]), camera_end: text, start: frameState, end: frameState,
  changes: z.record(text),
});
export const directedChapterSchema = z.object({
  scenes: z.array(sceneSchema).max(24),
  shots: z.array(z.object({
    line: z.string().max(600), purpose: z.string().min(1).max(300), visual: z.string().min(1).max(2200),
    action: z.string().min(1).max(600), transition: z.enum(["cut", "continue"]), duration: z.number().int().min(2).max(10),
    direction: z.object({ continuity_fallback: z.literal(true).optional(), emotion: z.enum(narrationEmotions).optional(), animation_priority: z.number().int().min(0).max(3).optional(), still_motion: z.enum(["push","pan","hold"]).optional(), chain: frameChainPlan.optional(), edit_region: regionSchema.nullish(), scene_id: z.string().min(1).max(80), camera: text, start_pose: pose, end_pose: pose,
      movements: z.array(text).min(1).max(5), motion_prompt: z.string().min(1).max(2200),
      start_state: text, end_state: text, continuity: z.enum(["shared", "extracted", "independent"]) }),
  })).min(1).max(48),
});
// The strict wire schema intentionally has no optional fields or numeric/string bounds.
export const frameCheckSchema = z.object({ identity: z.boolean(), pose: z.boolean(), camera: z.boolean(), lighting: z.boolean(), landmarks: z.boolean(), props: z.boolean(), feasible: z.boolean(), issues: z.array(z.string()), correction: z.string(), offending_frame: z.enum(["start", "end"]), edit_region: z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }).nullable() });
export const sceneObservationSchema = z.object({ scene: z.object({
  id: z.string(), layout: z.string(), materials: z.string(), lighting: z.string(),
  cast: z.array(z.object({ id: z.string(), appearance: z.string(), position: z.string(), facing: z.string() })),
  props: z.array(z.object({
    id: z.string(), position: z.string(), owner: z.string(), hand: z.string(), in_opening: z.boolean(),
  })),
  landmarks: z.array(z.object({ id: z.string(), position: z.string() })),
}) });
export const spatialSceneSchema = sceneSchema.extend({
  cast: z.array(z.object({ id: text, appearance: text, position: text, facing: text })),
  props: z.array(propSchema),
  landmarks: z.array(z.object({ id: text, position: text })),
});
export const normalizeObservedScene = (observation: z.infer<typeof sceneObservationSchema>, spatial = false) => {
  return (spatial ? spatialSceneSchema : sceneSchema).parse({
    ...observation.scene,
    props: observation.scene.props.map(({ in_opening, ...prop }) =>
      !in_opening && !prop.position.trim()
        ? { ...prop, position: "Offscreen, position unknown from the opening image" }
        : prop),
  });
};
