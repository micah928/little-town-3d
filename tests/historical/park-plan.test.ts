import { describe, expect, it } from "vitest";
import { cityConfig } from "../../src/world/city-scale";
import { generateTown } from "../../src/world/generation";
import { pointInPolygon } from "../../src/world/coordinates";
import { distanceToParkPaths, parkPathLines } from "../../src/world/historical-props/park-plan";

const world = generateTown({ config: cityConfig("stage7", { seed: "4242" }) });
const parks = world.blocks.filter((block) => block.zone === "park");

function parkTrees(block: (typeof parks)[number]) {
  return world.props.filter(
    (prop) => prop.kind === "tree" && pointInPolygon(prop.position, block.polygon)
  );
}

describe("park planting plan", () => {
  it("lays a deterministic ring and cross of paths in every park", () => {
    for (const park of parks) {
      const first = parkPathLines(park);
      const second = parkPathLines(park);
      expect(first).toEqual(second);
      expect(first.length).toBeGreaterThanOrEqual(3);
      const start = first[0].points[0];
      expect(distanceToParkPaths(start.x, start.z, first)).toBeCloseTo(0, 5);
      expect(distanceToParkPaths(start.x + 40, start.z + 40, first)).toBeGreaterThan(1);
    }
  });

  it("plants a species-mixed grove inside every park, clear of its paths", () => {
    for (const park of parks) {
      const trees = parkTrees(park);
      const paths = parkPathLines(park);
      expect(trees.length).toBeGreaterThan(park.area > 4000 ? 80 : 12);
      expect(new Set(trees.map((tree) => tree.species)).size).toBeGreaterThanOrEqual(3);
      expect(trees.every((tree) => tree.species)).toBe(true);
      for (const tree of trees) {
        expect(distanceToParkPaths(tree.position.x, tree.position.z, paths)).toBeGreaterThan(2.8);
      }
    }
  });

  it("differentiates river, civic and residential planting", () => {
    expect(world.props.filter((prop) => prop.kind === "willow").length).toBeGreaterThan(10);
    expect(world.props.filter((prop) => prop.kind === "tree" && prop.species === "cypress").length).toBeGreaterThan(5);
    expect(world.props.filter((prop) => prop.kind === "tree" && prop.species === "peach").length).toBeGreaterThan(5);
  });
});
