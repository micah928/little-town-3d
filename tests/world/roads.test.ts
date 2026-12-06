import { describe, it, expect } from "vitest";
import { generateRoadNetwork } from "../../src/world/roads";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";

describe("roads", () => {
  const net = generateRoadNetwork(DEFAULT_TOWN_CONFIG);

  it("generates deterministic network", () => {
    const net2 = generateRoadNetwork(DEFAULT_TOWN_CONFIG);
    expect(JSON.stringify(net)).toBe(JSON.stringify(net2));
  });

  it("has correct number of intersections", () => {
    const intersections = net.nodes.filter((n) => n.type === "intersection");
    expect(intersections.length).toBe(
      DEFAULT_TOWN_CONFIG.verticalRoads.length * DEFAULT_TOWN_CONFIG.horizontalRoads.length
    );
  });

  it("endpoints sit on the town boundary", () => {
    const endpoints = net.nodes.filter((n) => n.type === "endpoint");
    expect(endpoints.length).toBeGreaterThan(0);
    for (const n of endpoints) {
      const onBoundary =
        Math.abs(n.position.x) === DEFAULT_TOWN_CONFIG.width / 2 ||
        Math.abs(n.position.z) === DEFAULT_TOWN_CONFIG.depth / 2;
      expect(onBoundary).toBe(true);
    }
  });

  it("all edges reference valid nodes", () => {
    const ids = new Set(net.nodes.map((n) => n.id));
    for (const e of net.edges) {
      expect(ids.has(e.fromNodeId)).toBe(true);
      expect(ids.has(e.toNodeId)).toBe(true);
    }
  });

  it("edge widths match road type", () => {
    for (const e of net.edges) {
      expect(e.width).toBe(DEFAULT_TOWN_CONFIG.roadWidths[e.type]);
    }
  });

  it("no NaN coordinates", () => {
    for (const n of net.nodes) {
      expect(Number.isFinite(n.position.x)).toBe(true);
      expect(Number.isFinite(n.position.z)).toBe(true);
    }
  });
});
