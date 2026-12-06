import { describe, it, expect } from "vitest";
import { generateParcels } from "../../src/world/parcels";
import { generateBlocks } from "../../src/world/blocks";
import { assignZones } from "../../src/world/zoning";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { seededRandom } from "../../src/core/random";

function build() {
  const rng = seededRandom("test-parcels");
  const blocks = generateBlocks(DEFAULT_TOWN_CONFIG, DEFAULT_TOWN_CONFIG.verticalRoads, DEFAULT_TOWN_CONFIG.horizontalRoads);
  assignZones(DEFAULT_TOWN_CONFIG, blocks, DEFAULT_TOWN_CONFIG.verticalRoads, DEFAULT_TOWN_CONFIG.horizontalRoads, rng);
  const parcels = generateParcels(DEFAULT_TOWN_CONFIG, blocks, rng);
  return { blocks, parcels };
}

describe("parcels", () => {
  const { blocks, parcels } = build();

  it("generates parcels", () => {
    expect(parcels.length).toBeGreaterThan(0);
  });

  it("all parcels reference valid blocks", () => {
    const blockIds = new Set(blocks.map((b) => b.id));
    for (const p of parcels) {
      expect(blockIds.has(p.blockId)).toBe(true);
    }
  });

  it("parcel areas respect minimum", () => {
    for (const p of parcels) {
      expect(p.area).toBeGreaterThanOrEqual(DEFAULT_TOWN_CONFIG.minParcelArea - 1);
    }
  });

  it("deterministic", () => {
    const again = build();
    expect(JSON.stringify(parcels)).toBe(JSON.stringify(again.parcels));
  });

  it("no NaN in parcel data", () => {
    for (const p of parcels) {
      expect(Number.isFinite(p.area)).toBe(true);
      expect(Number.isFinite(p.center.x)).toBe(true);
      expect(Number.isFinite(p.center.z)).toBe(true);
    }
  });
});
