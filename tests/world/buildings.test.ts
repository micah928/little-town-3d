import { describe, it, expect } from "vitest";
import { generateBuildings } from "../../src/world/buildings";
import { generateParcels } from "../../src/world/parcels";
import { generateBlocks } from "../../src/world/blocks";
import { assignZones } from "../../src/world/zoning";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { seededRandom } from "../../src/core/random";
import { generateTown } from "../../src/world/generation";

function build() {
  const rng = seededRandom("bldg-test");
  const blocks = generateBlocks(DEFAULT_TOWN_CONFIG, DEFAULT_TOWN_CONFIG.verticalRoads, DEFAULT_TOWN_CONFIG.horizontalRoads);
  assignZones(DEFAULT_TOWN_CONFIG, blocks, DEFAULT_TOWN_CONFIG.verticalRoads, DEFAULT_TOWN_CONFIG.horizontalRoads, rng);
  const parcels = generateParcels(DEFAULT_TOWN_CONFIG, blocks, rng);
  const buildings = generateBuildings(DEFAULT_TOWN_CONFIG, parcels, blocks, rng);
  return { blocks, parcels, buildings };
}

describe("buildings", () => {
  const { parcels, buildings } = build();

  it("generates buildings", () => {
    expect(buildings.length).toBeGreaterThan(0);
  });

  it("buildings reference valid parcels and blocks", () => {
    const parcelIds = new Set(parcels.map((p) => p.id));
    for (const b of buildings) {
      expect(parcelIds.has(b.parcelId)).toBe(true);
      expect(b.blockId).toBeTruthy();
    }
  });

  it("building heights are positive and finite", () => {
    for (const b of buildings) {
      expect(Number.isFinite(b.height)).toBe(true);
      expect(b.height).toBeGreaterThan(0);
      expect(b.floors).toBeGreaterThan(0);
    }
  });

  it("building type matches zone", () => {
    const civicTypes = new Set(["school", "civic_center", "clinic"]);
    for (const b of buildings) {
      if (b.zone === "civic") expect(civicTypes.has(b.type)).toBe(true);
      if (b.zone === "residential") {
        expect(["house", "townhouse", "apartment"]).toContain(b.type);
      }
    }
  });

  it("deterministic", () => {
    const again = build();
    expect(JSON.stringify(buildings)).toBe(JSON.stringify(again.buildings));
  });

  it("full pipeline: parcel buildingId back-reference is consistent", () => {
    const world = generateTown({});
    for (const p of world.parcels) {
      if (p.buildingId) {
        expect(world.buildings.some((b) => b.id === p.buildingId)).toBe(true);
      }
    }
  });
});
