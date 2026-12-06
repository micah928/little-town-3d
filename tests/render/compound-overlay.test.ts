import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { generateTown } from "../../src/world/generation";
import type { TownWorld } from "../../src/world/types";
import {
  COMPOUND_TYPE_COLORS,
  COURTYARD_COLORS,
  FRONTAGE_COLORS,
  buildCompoundOverlay,
  countPartRoles,
  toWorld,
  type CompoundLayerFlags,
} from "../../src/render/compound/compound-overlay-data";
import { riverZAt } from "../../src/world/riverfront/frontage-generator";

const config = { ...DEFAULT_TOWN_CONFIG, seed: "little-town-001", stylePreset: "northern-song-bianjing" } as const;
const town: TownWorld = generateTown({ config });
const compounds = town.buildings.filter((building) => building.historical?.compound);

const OFF: CompoundLayerFlags = {
  bounds: false,
  courtyards: false,
  entrances: false,
  paths: false,
  frontage: false,
};
const only = (patch: Partial<CompoundLayerFlags>): CompoundLayerFlags => ({ ...OFF, ...patch });

describe("compound overlay", () => {
  it("frames every compound footprint with four bars", () => {
    const data = buildCompoundOverlay(town, only({ bounds: true }));
    expect(compounds.length).toBeGreaterThanOrEqual(6);
    expect(data.quads).toHaveLength(compounds.length * 4);
    expect(data.markers).toHaveLength(0);
    expect(data.lines).toHaveLength(0);
    for (const building of compounds) {
      const compound = building.historical!.compound!;
      const cos = Math.cos(building.rotation);
      const sin = Math.sin(building.rotation);
      const bars = data.quads.filter((candidate) => {
        const dx = candidate.x - building.position.x;
        const dz = candidate.z - building.position.z;
        const localX = dx * cos - dz * sin;
        const localZ = dx * sin + dz * cos;
        return (
          Math.abs(localX) <= compound.yard.width / 2 + 0.01 &&
          Math.abs(localZ) <= compound.yard.depth / 2 + 0.01 &&
          candidate.rotation === building.rotation &&
          candidate.color === COMPOUND_TYPE_COLORS[compound.type]
        );
      });
      expect(bars).toHaveLength(4);
      // The frame reaches the walls on both axes: no shrunken inner rectangle.
      const halfWidth = compound.yard.width / 2 + 0.01;
      const halfDepth = compound.yard.depth / 2 + 0.01;
      for (const bar of bars) {
        const dx = bar.x - building.position.x;
        const dz = bar.z - building.position.z;
        const localX = dx * cos - dz * sin;
        const localZ = dx * sin + dz * cos;
        const reachX = Math.abs(localX) + bar.width / 2;
        const reachZ = Math.abs(localZ) + bar.depth / 2;
        expect(reachX).toBeLessThanOrEqual(halfWidth);
        expect(reachZ).toBeLessThanOrEqual(halfDepth);
        expect(Math.max(reachX, reachZ)).toBeCloseTo(
          Math.max(halfWidth - 0.01, halfDepth - 0.01),
          2
        );
      }
    }
  });

  it("switches every sub-layer off on its own", () => {
    const empty = buildCompoundOverlay(town, OFF);
    expect(empty.quads).toHaveLength(0);
    expect(empty.markers).toHaveLength(0);
    expect(empty.lines).toHaveLength(0);

    const entrances = buildCompoundOverlay(town, only({ entrances: true }));
    const total = compounds.reduce((sum, building) => sum + building.historical!.compound!.entrances.length, 0);
    expect(entrances.markers).toHaveLength(total);
    expect(entrances.markers.every((marker) => marker.height > 0 && marker.width > 0)).toBe(true);

    const paths = buildCompoundOverlay(town, only({ paths: true }));
    const legs = compounds.reduce(
      (sum, building) =>
        sum + building.historical!.compound!.paths.reduce((legs, path) => legs + path.points.length - 1, 0),
      0
    );
    expect(paths.lines).toHaveLength(legs);
    // A spur hangs below its spine only in the data sense: both are drawn at the same height.
    expect(new Set(paths.lines.map((line) => line.y1)).size).toBe(1);
  });

  it("keeps every courtyard plate inside its own yard", () => {
    const data = buildCompoundOverlay(town, only({ courtyards: true }));
    const total = compounds.reduce((sum, building) => sum + building.historical!.compound!.courtyards.length, 0);
    expect(data.quads).toHaveLength(total);
    for (const building of compounds) {
      const compound = building.historical!.compound!;
      const cos = Math.cos(building.rotation);
      const sin = Math.sin(building.rotation);
      for (const courtyard of compound.courtyards) {
        const centre = toWorld(building, courtyard);
        const quad = data.quads.find(
          (candidate) =>
            Math.abs(candidate.x - centre.x) < 0.01 &&
            Math.abs(candidate.z - centre.z) < 0.01 &&
            Math.abs(candidate.width - Math.round(courtyard.width * 1000) / 1000) < 0.01 &&
            Math.abs(candidate.depth - Math.round(courtyard.depth * 1000) / 1000) < 0.01
        );
        expect(quad).toBeDefined();
        // Back to the building frame to prove the plate is not drifting off the yard.
        const dx = quad!.x - building.position.x;
        const dz = quad!.z - building.position.z;
        const localX = dx * cos - dz * sin;
        const localZ = dx * sin + dz * cos;
        expect(Math.abs(localX) + courtyard.width / 2).toBeLessThanOrEqual(compound.yard.width / 2 + 0.01);
        expect(Math.abs(localZ) + courtyard.depth / 2).toBeLessThanOrEqual(compound.yard.depth / 2 + 0.01);
        expect(quad!.color).toBe(COURTYARD_COLORS[courtyard.role]);
      }
    }
  });

  it("draws one riverfront band per measured segment, behind the row", () => {
    const plan = town.frontage!;
    const data = buildCompoundOverlay(town, only({ frontage: true }));
    const measured = plan.segments.filter((segment) => segment.z !== undefined);
    expect(measured).toHaveLength(plan.segments.length);
    expect(data.quads).toHaveLength(plan.segments.length);
    const river = town.river!;
    for (const segment of plan.segments) {
      const midX = (segment.startX + segment.endX) / 2;
      const waterZ = riverZAt(river, midX);
      const towardsWater = segment.z! < waterZ ? 1 : -1;
      const expectedZ = waterZ - towardsWater * (river.width / 2 + 0.4 + 0.8);
      const quad = data.quads.find((candidate) => Math.abs(candidate.x - midX) < 0.01);
      expect(quad).toBeDefined();
      // On the promenade, on the row's own bank, never inside the buildings.
      expect(quad!.z).toBeCloseTo(expectedZ, 2);
      expect(Math.sign(segment.z! - waterZ)).toBe(Math.sign(quad!.z - waterZ));
      expect(quad!.width).toBeLessThanOrEqual(segment.length);
      expect(quad!.color).toBe(FRONTAGE_COLORS[segment.kind]);
    }
  });

  it("counts the rooms it would draw", () => {
    const counts = countPartRoles(town);
    const total = compounds.reduce((sum, building) => sum + building.historical!.compound!.parts.length, 0);
    expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(total);
    // Every mansion varies with its lot: one gets a garden plot where another gets a stable.
    expect(counts["servant-room"]).toBeGreaterThanOrEqual(1);
    expect(counts.kitchen).toBeGreaterThanOrEqual(1);
    const halls = compounds.filter((building) =>
      building.historical!.compound!.parts.some((part) => part.role === "main-hall")
    ).length;
    expect(counts["main-hall"]).toBe(halls);
  });

  it("is deterministic for the same world", () => {
    const flags: CompoundLayerFlags = { bounds: true, courtyards: true, entrances: true, paths: true, frontage: true };
    expect(buildCompoundOverlay(town, flags)).toEqual(buildCompoundOverlay(town, flags));
  });
});
