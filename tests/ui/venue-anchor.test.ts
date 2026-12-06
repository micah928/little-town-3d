import { describe, expect, it } from "vitest";
import { venueAnchor } from "../../src/ui/shell/venue-anchor";
import type { TownWorld } from "../../src/world/types";

const world = {
  roads: {
    edges: [
      { id: "edge-1", points: [{ x: 0, z: 0 }, { x: 10, z: 0 }] },
      { id: "bridge-road", points: [{ x: 40, z: 40 }, { x: 50, z: 40 }] },
    ],
  },
  greenSpaces: [{ id: "green-1", center: { x: -20, z: 5 } }],
  docks: [{ id: "dock-1", position: { x: 7, z: -9 } }],
  bridges: [{ id: "bridge-1", roadId: "bridge-road" }],
  buildings: [{ id: "bldg-1", entrance: { x: 3, z: 8 } }],
} as unknown as TownWorld;

describe("venue anchor", () => {
  it("anchors a street at the midpoint of its edge", () => {
    expect(venueAnchor(world, "edge-1")).toEqual({ x: 5, z: 0 });
  });

  it("anchors parks, docks and buildings at their own points", () => {
    expect(venueAnchor(world, "green-1")).toEqual({ x: -20, z: 5 });
    expect(venueAnchor(world, "dock-1")).toEqual({ x: 7, z: -9 });
    expect(venueAnchor(world, "bldg-1")).toEqual({ x: 3, z: 8 });
  });

  it("anchors a bridge on the road that crosses it", () => {
    expect(venueAnchor(world, "bridge-1")).toEqual({ x: 45, z: 40 });
  });

  it("returns null for the river course and unknown ids", () => {
    expect(venueAnchor(world, "water:race-course")).toBeNull();
    expect(venueAnchor(world, "nowhere")).toBeNull();
  });
});
