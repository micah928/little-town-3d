import { describe, expect, it } from "vitest";
import { flowArrows } from "../../src/render/traffic-effects/network-line-geometry";
import type { WaterwayNetwork } from "../../src/world/waterway/waterway-types";

function networkWithEdge(length: number): WaterwayNetwork {
  return {
    version: "test",
    nodes: [],
    slots: [],
    edges: [
      {
        id: "edge-test",
        fromNodeId: "a",
        toNodeId: "b",
        points: [
          { x: 0, y: 0, z: 0 },
          { x: length, y: 0, z: 0 },
        ],
        length,
        width: 12,
        depth: 2,
        direction: "bidirectional",
        maxVesselWidth: 4,
        maxVesselLength: 20,
        maxSpeed: 2,
        costFactor: 1,
      },
    ],
  };
}

describe("flowArrows", () => {
  it("places three line segments per arrow along the real tangent", () => {
    const built = flowArrows(networkWithEdge(40), 18, 0.12);
    expect(built.count).toBe(6);
    const position = built.geometry.getAttribute("position");
    expect(position.count).toBe(12);
    // First arrow starts half a spacing in and points along +X.
    expect(position.getX(0)).toBeCloseTo(9, 5);
    expect(position.getY(0)).toBeCloseTo(0.12, 5);
    expect(position.getZ(0)).toBeCloseTo(0, 5);
    expect(position.getX(1)).toBeCloseTo(10.8, 5);
    expect(position.getY(1)).toBeCloseTo(0.12, 5);
    expect(position.getZ(1)).toBeCloseTo(0, 5);
    // The two barbs straddle the tangent on opposite sides.
    expect(position.getZ(3)).toBeGreaterThan(0);
    expect(position.getZ(5)).toBeLessThan(0);
    built.geometry.dispose();
  });

  it("stays empty for a degenerate edge", () => {
    const built = flowArrows(networkWithEdge(0), 18, 0.12);
    expect(built.count).toBe(0);
    expect(built.geometry.getAttribute("position").count).toBe(0);
    built.geometry.dispose();
  });
});
