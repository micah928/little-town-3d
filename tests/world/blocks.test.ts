import { describe, it, expect } from "vitest";
import { generateBlocks } from "../../src/world/blocks";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { polygonWithinBounds, polygonAbsArea } from "../../src/world/coordinates/coordinate-utils";

describe("blocks", () => {
  const blocks = generateBlocks(
    DEFAULT_TOWN_CONFIG,
    DEFAULT_TOWN_CONFIG.verticalRoads,
    DEFAULT_TOWN_CONFIG.horizontalRoads
  );

  it("generates at least one block", () => {
    expect(blocks.length).toBeGreaterThan(0);
  });

  it("blocks have unique IDs", () => {
    const ids = new Set(blocks.map((b) => b.id));
    expect(ids.size).toBe(blocks.length);
  });

  it("blocks are within town bounds", () => {
    const b = {
      minX: -DEFAULT_TOWN_CONFIG.width / 2,
      maxX: DEFAULT_TOWN_CONFIG.width / 2,
      minZ: -DEFAULT_TOWN_CONFIG.depth / 2,
      maxZ: DEFAULT_TOWN_CONFIG.depth / 2,
    };
    for (const block of blocks) {
      expect(polygonWithinBounds(block.polygon, b)).toBe(true);
    }
  });

  it("blocks have positive area", () => {
    for (const block of blocks) {
      expect(polygonAbsArea(block.polygon)).toBeGreaterThan(0);
      expect(block.area).toBeGreaterThan(0);
    }
  });

  it("deterministic generation", () => {
    const b2 = generateBlocks(
      DEFAULT_TOWN_CONFIG,
      DEFAULT_TOWN_CONFIG.verticalRoads,
      DEFAULT_TOWN_CONFIG.horizontalRoads
    );
    expect(JSON.stringify(blocks)).toBe(JSON.stringify(b2));
  });
});
