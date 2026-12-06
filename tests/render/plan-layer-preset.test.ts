import { describe, expect, it } from "vitest";
import type { LayerKey } from "../../src/render/store/useTownStore";
import {
  PLAN_LAYERS,
  restorePlanLayers,
  revealPlanLayers,
  type LayerFlags,
} from "../../src/render/store/plan-layer-preset";

const ALL_KEYS: LayerKey[] = [
  "roads",
  "buildings",
  "green",
  "blocks",
  "parcels",
  "zones",
  "grid",
  "river",
  "bridges",
  "shops",
  "compounds",
  "frontage",
];

function flags(on: readonly LayerKey[]): LayerFlags {
  const out = {} as LayerFlags;
  for (const key of ALL_KEYS) out[key] = on.includes(key);
  return out;
}

describe("plan layer preset", () => {
  it("turns the reading set on and reports only what it forced", () => {
    const { layers, forced } = revealPlanLayers(flags(["roads", "buildings", "green", "compounds"]));
    for (const key of PLAN_LAYERS) expect(layers[key]).toBe(true);
    expect(forced).toEqual(["blocks", "parcels", "zones", "grid"]);
    expect(layers.compounds).toBe(true);
  });

  it("restores the forced layers and leaves the reader's other toggles alone", () => {
    const before = flags(["roads", "buildings", "green", "compounds"]);
    const revealed = revealPlanLayers(before);
    const restored = restorePlanLayers({ ...revealed.layers, frontage: true }, revealed.forced);
    for (const key of revealed.forced) expect(restored[key]).toBe(false);
    expect(restored.frontage).toBe(true);
    expect(restored.roads).toBe(true);
    expect(restored.compounds).toBe(true);
  });

  it("forces nothing when the whole set is already on", () => {
    const { forced, layers } = revealPlanLayers(flags(PLAN_LAYERS));
    expect(forced).toEqual([]);
    expect(layers).toEqual(flags(PLAN_LAYERS));
  });
});
