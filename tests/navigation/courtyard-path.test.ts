import { describe, expect, it } from "vitest";
import type { Building } from "../../src/world/types";
import type { CompoundPart } from "../../src/world/types/compound-massing";
import { generateTown } from "../../src/world/generation";
import { planCourtyardPath } from "../../src/world/navigation/courtyard-path-generator";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const compounds = town.buildings.filter((building) => building.historical?.compound);

/** The frame the massing parts are authored in, recovered from world coordinates. */
function toLocal(building: Building, point: { x: number; z: number }): { x: number; z: number } {
  const dx = point.x - building.position.x;
  const dz = point.z - building.position.z;
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}

function inRect(point: { x: number; z: number }, part: CompoundPart): boolean {
  return Math.abs(point.x - part.x) <= part.width / 2 + 1e-6 && Math.abs(point.z - part.z) <= part.depth / 2 + 1e-6;
}

function segmentInRect(a: { x: number; z: number }, b: { x: number; z: number }, part: CompoundPart): boolean {
  const minX = part.x - part.width / 2;
  const maxX = part.x + part.width / 2;
  const minZ = part.z - part.depth / 2;
  const maxZ = part.z + part.depth / 2;
  if (inRect(a, part) || inRect(b, part)) return true;
  let t0 = 0;
  let t1 = 1;
  const clip = (origin: number, delta: number, low: number, high: number): boolean => {
    if (Math.abs(delta) < 1e-9) return origin >= low && origin <= high;
    const enter = (low - origin) / delta;
    const leave = (high - origin) / delta;
    t0 = Math.max(t0, Math.min(enter, leave));
    t1 = Math.min(t1, Math.max(enter, leave));
    return t0 <= t1;
  };
  return clip(a.x, b.x - a.x, minX, maxX) && clip(a.z, b.z - a.z, minZ, maxZ);
}

/** Everything a route may not cross: paved ground and the two open gateways are walkable. */
const OPEN = new Set(["court", "gate", "yimen", "stable-yard"]);
const solids = (building: Building): CompoundPart[] =>
  (building.historical?.compound?.parts ?? []).filter((part) => !OPEN.has(part.role));

describe("courtyard path planning", () => {
  it("plans a yard for every walled compound", () => {
    expect(compounds.length, "landmark compounds").toBe(6);
    for (const building of compounds) {
      const path = planCourtyardPath(building);
      expect(path, building.id + " path").not.toBeNull();
      if (!path) continue;
      const gate = path.nodes.find((node) => node.type === "gate");
      const court = path.nodes.find((node) => node.type === "court");
      expect(gate, building.id + " gate").toBeDefined();
      expect(court, building.id + " court hub").toBeDefined();
      const axisHall = path.nodes.some((node) => node.partRole === "main-hall" || node.partRole === "lecture-hall");
      expect(axisHall, building.id + " axis hall door").toBe(true);
      expect(path.edges.length, building.id + " edges").toBe(path.nodes.length - 1);
      for (const edge of path.edges) {
        expect(edge.points.length, building.id + " edge polylines").toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("puts the gate behind the facade, inside the yard", () => {
    for (const building of compounds) {
      const path = planCourtyardPath(building);
      if (!path) continue;
      const gate = path.nodes.find((node) => node.type === "gate")!;
      const local = toLocal(building, gate);
      const compound = building.historical!.compound!;
      expect(Math.abs(local.x), building.id + " gate on the axis").toBeLessThan(0.05);
      expect(Math.abs(local.z), building.id + " gate inside the walls").toBeLessThan(compound.yard.depth / 2 - 0.6);
      const toCentre = Math.hypot(gate.x - building.position.x, gate.z - building.position.z);
      const facade = Math.hypot(building.entrance.x - building.position.x, building.entrance.z - building.position.z);
      expect(toCentre, building.id + " gate is inside the footprint").toBeLessThan(facade);
    }
  });

  it("keeps every node and every leg inside the yard walls", () => {
    for (const building of compounds) {
      const path = planCourtyardPath(building);
      if (!path) continue;
      const compound = building.historical!.compound!;
      const inner = { x: compound.yard.width / 2 - 0.16, z: compound.yard.depth / 2 - 0.16 };
      const points = [...path.nodes.map((node) => ({ x: node.x, z: node.z })), ...path.edges.flatMap((edge) => edge.points)];
      for (const point of points) {
        const local = toLocal(building, point);
        expect(Math.abs(local.x), building.id + " inside the side walls").toBeLessThanOrEqual(inner.x + 0.01);
        expect(Math.abs(local.z), building.id + " inside the front and back walls").toBeLessThanOrEqual(inner.z + 0.01);
      }
    }
  });

  it("never walks a leg through a hall, a wing or a wall", () => {
    for (const building of compounds) {
      const path = planCourtyardPath(building);
      if (!path) continue;
      const parts = solids(building);
      for (const edge of path.edges) {
        const local = edge.points.map((point) => toLocal(building, point));
        for (let i = 1; i < local.length; i += 1) {
          for (const part of parts) {
            expect(
              segmentInRect(local[i - 1], local[i], part),
              building.id + " leg enters " + part.role + " at (" + part.x.toFixed(2) + "," + part.z.toFixed(2) + ")",
            ).toBe(false);
          }
        }
      }
    }
  });

  it("steps around the screen wall instead of through it", () => {
    const walled = compounds.filter((building) =>
      building.historical!.compound!.parts.some((part) => part.role === "screen-wall"),
    );
    expect(walled.length, "compounds with a screen wall").toBe(3);
    for (const building of walled) {
      const path = planCourtyardPath(building)!;
      const spine = path.edges.find((edge) => edge.from === "gate")!;
      const screen = building.historical!.compound!.parts.find((part) => part.role === "screen-wall")!;
      expect(spine.points.length, building.id + " spine detours").toBe(4);
      const local = spine.points.map((point) => toLocal(building, point));
      const insideBand = local.filter((point) => Math.abs(point.z - screen.z) < screen.depth / 2);
      expect(insideBand.length, building.id + " spine keeps out of the screen wall band").toBe(0);
    }
  });

  it("gives every mansion room a door onto the yard, whatever its programme", () => {
    const mansions = compounds.filter((building) => building.historical?.archetype === "courtyard-mansion");
    expect(mansions.length, "mansion compounds").toBe(3);
    expect(new Set(mansions.map((building) => building.historical!.compound!.tier)).size, "three distinct tiers").toBe(3);
    for (const building of mansions) {
      const path = planCourtyardPath(building)!;
      const wired = path.nodes.filter((node) => node.type === "door").map((node) => node.partRole);
      const rooms = building.historical!.compound!.parts.filter(
        (part) => part.walkable && !OPEN.has(part.role) && part.role !== "perimeter-wall" && part.role !== "screen-wall",
      );
      expect(rooms.length, building.id + " rooms").toBeGreaterThanOrEqual(4);
      for (const room of rooms) {
        expect(wired, building.id + " " + room.role).toContain(room.role);
      }
      expect(path.blockedPartRoles, building.id + " unreachable rooms").toEqual([]);
    }
  });

  it("reaches every yamen room through the 仪门 and leaves nothing behind a wall", () => {
    const yamen = compounds.find((building) => building.historical?.archetype === "yamen")!;
    const compound = yamen.historical!.compound!;
    expect(compound.parts.some((part) => part.role === "side-hall"), "yamen side halls").toBe(false);
    const rooms = compound.parts.filter((part) => part.walkable && !OPEN.has(part.role));
    expect(rooms.map((room) => room.role).sort(), "walkable programme").toEqual([
      "main-hall",
      "office",
      "waiting-hall",
    ]);
    const path = planCourtyardPath(yamen)!;
    const wired = path.nodes.filter((node) => node.type === "door").map((node) => node.partRole);
    for (const room of rooms) {
      expect(wired, yamen.id + " " + room.role).toContain(room.role);
    }
    expect(path.blockedPartRoles, "unreachable rooms").toEqual([]);
    // The 仪门 is an opening on the axis, not a mass: the spine runs straight through
    // it instead of detouring the way it must around a mansion's 影壁.
    const threshold = compound.parts.find((part) => part.role === "yimen")!;
    const spine = path.edges.find((edge) => edge.from === "gate")!;
    const local = spine.points.map((point) => toLocal(yamen, point));
    const zs = local.map((point) => point.z);
    expect(Math.max(...zs), "spine starts in front of the 仪门").toBeGreaterThan(threshold.z);
    expect(Math.min(...zs), "spine ends behind the 仪门, in the cross court").toBeLessThan(threshold.z);
    expect(local.every((point) => Math.abs(point.x) < 0.05), "spine stays on the axis").toBe(true);
    expect(local.length, "straight axis, no screen wall detour").toBe(2);
  });

  it("rotates with the building instead of assuming a world-aligned yard", () => {
    const rotated = compounds.filter((building) => Math.abs(building.rotation) > 0.1);
    expect(rotated.length, "rotated compounds").toBeGreaterThan(0);
    for (const building of rotated) {
      const path = planCourtyardPath(building)!;
      const gate = path.nodes.find((node) => node.type === "gate")!;
      const local = toLocal(building, gate);
      expect(Math.abs(local.x), building.id + " gate stays on the local axis").toBeLessThan(0.05);
      expect(local.z, building.id + " gate sits toward the street side").toBeGreaterThan(0);
    }
  });
});
