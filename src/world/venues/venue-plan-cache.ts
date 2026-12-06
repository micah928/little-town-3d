import type { TownWorld } from "../types";
import { planVenueDressing } from "./venue-dressing";
import type { VenueDressingPlan } from "./venue-types";

/**
 * Planning the venue dressing costs ~200 ms on a stage7 world, and both the
 * renderer and the venue panel ask for it. The panel remounts every time its
 * nav section is opened, so the plan is cached against the world instance
 * instead of recomputed per mount. Only the default-options call is cached.
 */
const cache = new WeakMap<TownWorld, VenueDressingPlan>();

export function venueDressingFor(world: TownWorld): VenueDressingPlan {
  const cached = cache.get(world);
  if (cached) return cached;
  const plan = planVenueDressing(world);
  cache.set(world, plan);
  return plan;
}
