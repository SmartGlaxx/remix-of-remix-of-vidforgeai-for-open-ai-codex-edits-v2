import { z } from "npm:zod@3";
import { candidateSchema, retentionSchema } from "./hookWriter.ts";
import { hookCriteria } from "./hookIntelligence.ts";

const rating = z.object({score:z.number().min(0).max(100),reason:z.string().max(220)});
const ratings = z.object(Object.fromEntries(hookCriteria.map(key=>[key,rating])) as Record<typeof hookCriteria[number],typeof rating>);
const spec = candidateSchema.extend({
  openingNarration:z.string().trim().max(1000),
  ratings,score:z.number().min(0).max(100),estimatedSeconds:z.number().finite().nonnegative(),
  status:z.enum(["passed","weak"]),strategySource:z.enum(["auto","user"]),userAuthored:z.boolean(),
  attempts:z.number().int().min(1),failedChecks:z.array(z.string().max(260)).max(25),
});
export const productionHookPlanSchema = z.object({
  selected:spec,candidates:z.array(spec).max(5),retention:retentionSchema.optional(),chapterAnchors:z.array(z.string().max(140)).max(15).optional(),
});
