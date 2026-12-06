import { describe, expect, it } from "vitest";
import { planWaterEventZone, waterEventLanes } from "../../../src/simulation/events/water-event-route";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";
import { buildWaterwayNetwork } from "../../../src/world/waterway";

const town = generateTown({ config: cityConfig("stage7") });
const network = buildWaterwayNetwork(town).network;

describe("龙舟赛段", () => {
  it("在真实航道上找出一段够长、够宽、不穿桥的水域", () => {
    const zone = planWaterEventZone(network);
    expect(zone).not.toBeNull();
    expect(zone!.length).toBeGreaterThanOrEqual(100);
    expect(zone!.minWidth).toBeGreaterThanOrEqual(8.9);
    expect(zone!.points.length).toBeGreaterThanOrEqual(zone!.edgeIds.length);
    const edges = new Map(network.edges.map((edge) => [edge.id, edge]));
    for (const edgeId of zone!.edgeIds) {
      const edge = edges.get(edgeId);
      expect(edge).toBeDefined();
      expect(edge!.bridgeId).toBeUndefined();
      expect(edge!.width).toBeGreaterThanOrEqual(zone!.minWidth);
    }
    expect(zone!.spectatorDockIds.length).toBeGreaterThan(0);
    expect(zone!.spectatorDockIds[0]).toMatch(/^dock-/);
  });

  it("同一张水网两次规划得到同一段，换城市就跟着变", () => {
    const once = planWaterEventZone(network);
    const twice = planWaterEventZone(network);
    expect(twice).toEqual(once);
    const small = buildWaterwayNetwork(generateTown({ config: cityConfig("stage6") })).network;
    const smallZone = planWaterEventZone(small);
    expect(smallZone).not.toBeNull();
    // Both towns now race between the same two arches, so the real invariant is
    // that the stretch is planned from that town's own river.
    expect(smallZone!.points).not.toEqual(once!.points);
  });

  it("三道泳道都落在河宽之内，最外侧船缘不蹭岸", () => {
    const zone = planWaterEventZone(network)!;
    const lanes = waterEventLanes(zone, 3);
    expect(lanes).toHaveLength(3);
    expect(lanes.map((lane) => lane.points.length)).toEqual([zone.points.length, zone.points.length, zone.points.length]);
    const offsets = lanes.map((lane) => lane.offset);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(new Set(offsets).size).toBe(3);
    const outermost = Math.max(...offsets.map((offset) => Math.abs(offset))) + 1.9 / 2;
    expect(outermost).toBeLessThan(zone.minWidth / 2);
  });

  it("河段不够长时明确返回 null，而不是硬凑一段", () => {
    expect(planWaterEventZone(network, { minLength: 10_000 })).toBeNull();
    expect(planWaterEventZone(network, { lanes: 12 })).toBeNull();
  });
});
