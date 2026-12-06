import type { LayerKey } from "./useTownStore";

export type LayerFlags = Record<LayerKey, boolean>;

/** 营城图志 reads the city as a drawing: outlines, parcels, roads and the plan grid. */
export const PLAN_LAYERS: LayerKey[] = ["roads", "buildings", "green", "blocks", "parcels", "zones", "grid"];

/**
 * Turns the reading set on and reports the keys this call actually forced. A
 * layer the reader already had on is not reported, so leaving the view never
 * switches off a layer they chose themselves.
 */
export function revealPlanLayers(layers: LayerFlags): { layers: LayerFlags; forced: LayerKey[] } {
  const next: LayerFlags = { ...layers };
  const forced: LayerKey[] = [];
  for (const key of PLAN_LAYERS) {
    if (next[key]) continue;
    next[key] = true;
    forced.push(key);
  }
  return { layers: next, forced };
}

/** Puts back exactly what revealPlanLayers forced; every other toggle stays as the reader left it. */
export function restorePlanLayers(layers: LayerFlags, forced: readonly LayerKey[]): LayerFlags {
  const next: LayerFlags = { ...layers };
  for (const key of forced) next[key] = false;
  return next;
}
