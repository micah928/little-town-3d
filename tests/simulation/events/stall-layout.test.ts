import { describe, expect, it } from "vitest";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";
import { buildLocationIndex } from "../../../src/simulation/locations";
import { planStallLayout } from "../../../src/simulation/events/stall-layout";
import { isInRiverCorridor } from "../../../src/world/river/river-geometry";

const town = generateTown({ config: cityConfig("stage6") });
const locations = buildLocationIndex(town);
const bridges = town.bridges ?? [];
const river = town.river;

function insideBuilding(x: number, z: number): boolean {
  for (const building of town.buildings) {
    const dx = x - building.position.x;
    const dz = z - building.position.z;
    const cos = Math.cos(-building.rotation);
    const sin = Math.sin(-building.rotation);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    if (Math.abs(localX) <= building.width / 2 && Math.abs(localZ) <= building.depth / 2) return true;
  }
  return false;
}

const marketEdge = town.roads.edges.find((edge) => edge.streetClass === "market-main");
const narrowEdge = town.roads.edges.find((edge) => edge.streetClass === "connector");
const green = town.greenSpaces[0];
const bridge = bridges[0];

describe("temporary stall layout", () => {
  it("puts a market's stalls in the kerb of a real market street", () => {
    const layout = planStallLayout({
      venueId: marketEdge!.id,
      locations,
      roads: town.roads,
      greenSpaces: town.greenSpaces,
      buildings: town.buildings,
      bridges,
      river,
      count: 6,
    });
    expect(layout.reason).toBeUndefined();
    expect(layout.slots.length).toBe(6);
    for (const slot of layout.slots) {
      expect(Number.isFinite(slot.x) && Number.isFinite(slot.z)).toBe(true);
      expect(insideBuilding(slot.x, slot.z)).toBe(false);
      expect(isInRiverCorridor(river!, slot, 0)).toBe(false);
      expect(Number.isFinite(slot.rotation)).toBe(true);
    }
    // Two calls, same street, same stalls: the planner is deterministic.
    const again = planStallLayout({
      venueId: marketEdge!.id,
      locations,
      roads: town.roads,
      greenSpaces: town.greenSpaces,
      buildings: town.buildings,
      bridges,
      river,
      count: 6,
    });
    expect(again.slots).toEqual(layout.slots);
  });

  it("refuses a six-metre lane instead of blocking it", () => {
    const layout = planStallLayout({
      venueId: narrowEdge!.id,
      locations,
      roads: town.roads,
      greenSpaces: town.greenSpaces,
      buildings: town.buildings,
      bridges,
      river,
      count: 4,
    });
    expect(layout.slots).toEqual([]);
    expect(layout.reason).toBe("narrow-street");
  });

  it("never puts stalls on a bridge deck, and caps the request", () => {
    const onBridge = planStallLayout({
      venueId: bridge!.roadId,
      locations,
      roads: town.roads,
      greenSpaces: town.greenSpaces,
      buildings: town.buildings,
      bridges,
      river,
      count: 4,
    });
    expect(onBridge.slots).toEqual([]);
    expect(onBridge.reason).toBe("unknown-venue");

    const capped = planStallLayout({
      venueId: marketEdge!.id,
      locations,
      roads: town.roads,
      greenSpaces: town.greenSpaces,
      buildings: town.buildings,
      bridges,
      river,
      count: 90,
    });
    expect(capped.requested).toBe(32);
    expect(capped.slots.length).toBeLessThanOrEqual(32);
  });

  it("fills a green space from its centre outwards", () => {
    const layout = planStallLayout({
      venueId: green!.id,
      locations,
      roads: town.roads,
      greenSpaces: town.greenSpaces,
      buildings: town.buildings,
      bridges,
      river,
      count: 4,
    });
    expect(layout.slots.length).toBeGreaterThan(0);
    for (const slot of layout.slots) {
      expect(insideBuilding(slot.x, slot.z)).toBe(false);
      expect(isInRiverCorridor(river!, slot, 0)).toBe(false);
    }
    const distances = layout.slots.map((slot) => Math.hypot(slot.x - green!.center.x, slot.z - green!.center.z));
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });

  it("reports an unknown venue", () => {
    const layout = planStallLayout({
      venueId: "not-a-place",
      locations,
      roads: town.roads,
      greenSpaces: town.greenSpaces,
      buildings: town.buildings,
      bridges,
      river,
      count: 3,
    });
    expect(layout.reason).toBe("unknown-venue");
    expect(layout.slots).toEqual([]);
  });
});