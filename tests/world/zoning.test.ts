import { describe, it, expect } from "vitest";
import { assignZones } from "../../src/world/zoning";
import { generateBlocks } from "../../src/world/blocks";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { seededRandom } from "../../src/core/random";
import type { ZoneType } from "../../src/world/types";

describe("zoning", () => {
  it("assigns a zone to every block", () => {
    const rng = seededRandom("zoning-1");
    const blocks = generateBlocks(DEFAULT_TOWN_CONFIG, DEFAULT_TOWN_CONFIG.verticalRoads, DEFAULT_TOWN_CONFIG.horizontalRoads);
    assignZones(DEFAULT_TOWN_CONFIG, blocks, DEFAULT_TOWN_CONFIG.verticalRoads, DEFAULT_TOWN_CONFIG.horizontalRoads, rng);
    const valid: ZoneType[] = ["residential", "commercial", "office", "civic", "park", "mixed"];
    for (const b of blocks) {
      expect(valid).toContain(b.zone);
    }
  });

  it("deterministic zoning", () => {
    const run = () => {
      const rng = seededRandom("zoning-2");
      const blocks = generateBlocks(DEFAULT_TOWN_CONFIG, DEFAULT_TOWN_CONFIG.verticalRoads, DEFAULT_TOWN_CONFIG.horizontalRoads);
      assignZones(DEFAULT_TOWN_CONFIG, blocks, DEFAULT_TOWN_CONFIG.verticalRoads, DEFAULT_TOWN_CONFIG.horizontalRoads, rng);
      return blocks.map((b) => b.zone).join(",");
    };
    expect(run()).toBe(run());
  });

  it("produces at least one commercial zone", () => {
    const rng = seededRandom("zoning-3");
    const blocks = generateBlocks(DEFAULT_TOWN_CONFIG, DEFAULT_TOWN_CONFIG.verticalRoads, DEFAULT_TOWN_CONFIG.horizontalRoads);
    assignZones(DEFAULT_TOWN_CONFIG, blocks, DEFAULT_TOWN_CONFIG.verticalRoads, DEFAULT_TOWN_CONFIG.horizontalRoads, rng);
    expect(blocks.some((b) => b.zone === "commercial")).toBe(true);
  });
});
