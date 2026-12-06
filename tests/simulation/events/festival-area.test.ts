import { describe, expect, it } from "vitest";
import type { TownWorld } from "../../../src/world/types";
import { planFestivalArea } from "../../../src/simulation/events/festival-area";

const world = {
  bridges: [
    { id: "bridge-rainbow", center: { x: 0, z: 0 }, deckWidth: 12, landmark: true, roadId: "edge-bridge" },
  ],
  river: { width: 24, centerline: [{ x: -80, z: 0 }, { x: 80, z: 0 }] },
  docks: [],
  roads: {
    edges: [
      { id: "edge-bridge", width: 9, points: [{ x: 0, z: -12 }, { x: 0, z: 12 }] },
      { id: "edge-north", width: 6, points: [{ x: 0, z: -30 }, { x: 0, z: -15 }] },
      { id: "edge-south", width: 6, points: [{ x: 0, z: 15 }, { x: 0, z: 30 }] },
    ],
  },
} as unknown as TownWorld;

describe("planFestivalArea", () => {
  it("uses the landmark bridge and the nearest walkable road on each bank", () => {
    const area = planFestivalArea(world);
    expect(area).not.toBeNull();
    expect(area?.bridgeId).toBe("bridge-rainbow");
    expect(area?.north?.roadId).toBe("edge-north");
    expect(area?.south?.roadId).toBe("edge-south");
    expect(area?.primary?.roadId).toBe("edge-north");
    expect(area?.north?.point).toEqual({ x: 0, z: -15 });
    expect(area?.south?.point).toEqual({ x: 0, z: 15 });
  });

  it("rejects bridge deck, water band and docks", () => {
    const withDock = {
      ...world,
      docks: [{ id: "dock-1", position: { x: 0, z: -15 } }],
    } as unknown as TownWorld;
    const area = planFestivalArea(withDock);
    expect(area?.north).toBeNull();
    expect(area?.south?.roadId).toBe("edge-south");
  });
});