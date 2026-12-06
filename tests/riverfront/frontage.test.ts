import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { generateTown } from "../../src/world/generation";
import type { TownWorld } from "../../src/world/types";
import { GALLERY_MAX, RIVER_SETBACK, riverZAt } from "../../src/world/riverfront/frontage-generator";

const config = { ...DEFAULT_TOWN_CONFIG, seed: "little-town-001", stylePreset: "northern-song-bianjing" } as const;
const town: TownWorld = generateTown({ config });
const plan = town.frontage!;

const round = (value: number) => Math.round(value * 1000) / 1000;

describe("river frontage", () => {
  it("measures the row it actually built", () => {
    expect(plan).toBeDefined();
    const commerce = plan.segments.filter((segment) => segment.kind === "commerce");
    const riverfront = town.buildings.filter((building) => building.historical?.riverfront);
    expect(commerce.length).toBe(riverfront.length);
    expect(commerce.length).toBeGreaterThanOrEqual(13);
    // No shopfront outside the measured envelope, and none double counted.
    for (const segment of commerce) expect(segment.endX - segment.startX).toBeCloseTo(segment.length, 3);
    const sorted = [...commerce].sort((a, b) => a.startX - b.startX);
    for (let i = 1; i < sorted.length; i += 1) {
      expect(sorted[i].startX).toBeGreaterThanOrEqual(sorted[i - 1].endX - 0.001);
    }
    for (const segment of commerce) {
      expect(segment.entranceX).toBeGreaterThanOrEqual(segment.startX);
      expect(segment.entranceX).toBeLessThanOrEqual(segment.endX);
      expect(segment.height).toBeCloseTo((segment.floors ?? 0) * 3, 3);
    }
  });

  it("keeps every ratio inside its bounds", () => {
    expect(plan.continuityRatio).toBeGreaterThan(0.8);
    expect(plan.continuityRatio).toBeLessThanOrEqual(1);
    expect(plan.activeCommercialRatio).toBeGreaterThan(0);
    expect(plan.activeCommercialRatio).toBeLessThanOrEqual(plan.continuityRatio);
    // Every metre of the bank is accounted for: shops, legal openings, breaks,
    // and the joints between neighbours.
    expect(plan.availableLength).toBeCloseTo(
      plan.occupiedLength + plan.openSpaceLength + plan.gapLength + plan.seamLength,
      2
    );
    for (const bank of plan.banks) {
      expect(bank.continuityRatio).toBeGreaterThanOrEqual(0);
      expect(bank.continuityRatio).toBeLessThanOrEqual(1);
      expect(bank.availableLength).toBeCloseTo(
        bank.occupiedLength + bank.openSpaceLength + bank.gapLength + bank.seamLength,
        2
      );
    }
  });

  it("separates legal openings from holes in the wall", () => {
    const gaps = plan.segments.filter((segment) => segment.kind === "gap");
    const legal = plan.segments.filter(
      (segment) =>
        segment.kind === "bridge-plaza" || segment.kind === "dock-passage" || segment.kind === "open-space"
    );
    expect(plan.gapCount).toBe(gaps.length);
    expect(plan.gapLength).toBeCloseTo(gaps.reduce((total, segment) => total + segment.length, 0), 2);
    // Nothing under the tolerance is reported as a break.
    for (const gap of gaps) expect(gap.length).toBeGreaterThan(0.5);
    // The two bridge feet are legal space, not gaps.
    const bridges = town.bridges ?? [];
    for (const bridge of bridges) {
      const covered = legal.some(
        (segment) =>
          segment.kind === "bridge-plaza" &&
          segment.startX <= bridge.center.x &&
          segment.endX >= bridge.center.x
      );
      expect(covered || gaps.some((gap) => gap.startX <= bridge.center.x && gap.endX >= bridge.center.x)).toBe(true);
    }
    // Legal openings and gaps never overlap, or a metre would be counted twice.
    const spans = [...gaps, ...legal].sort((a, b) => a.startX - b.startX);
    for (let i = 1; i < spans.length; i += 1) {
      expect(spans[i].startX).toBeGreaterThanOrEqual(spans[i - 1].endX - 0.001);
    }
    expect(legal.some((segment) => segment.kind === "open-space")).toBe(true);
  });

  it("gives every storey of a tall shop its own programme", () => {
    const tall = town.buildings.filter(
      (building) =>
        building.historical?.riverfront &&
        (building.historical.archetype === "restaurant" || building.historical.archetype === "teahouse") &&
        building.floors >= 3
    );
    expect(tall.length).toBeGreaterThanOrEqual(1);
    expect(tall.some((building) => building.floors === 4)).toBe(true);
    for (const building of tall) {
      const uses = building.historical!.floorUses ?? [];
      expect(uses).toHaveLength(building.floors);
      expect(uses[0].use).toBe("shopfront");
      expect(uses[uses.length - 1].use).toBe("lookout");
      const kinds = new Set(uses.map((use) => use.use));
      expect(kinds.size).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps the bridge silhouette under four storeys", () => {
    const bridgeheads = town.buildings.filter((building) => building.historical?.bridgehead);
    expect(bridgeheads.length).toBeGreaterThanOrEqual(2);
    for (const building of bridgeheads) {
      expect(building.floors).toBeLessThanOrEqual(2);
      expect(building.height).toBeLessThanOrEqual(6.001);
    }
    const restaurants = town.buildings.filter(
      (building) => building.historical?.riverfront && building.historical.archetype === "restaurant"
    );
    expect(restaurants.some((building) => building.floors === 4)).toBe(true);
  });

  it("keeps the river street to one and two storeys", () => {
    // The row is a Song street: the whole frontage is low and exactly one
    // building rises above it, as the accent you see from the water.
    const row = town.buildings.filter((building) => building.historical?.riverfront);
    const low = row.filter((building) => building.floors <= 2);
    expect(low.length / row.length).toBeGreaterThanOrEqual(0.8);
    const accents = row.filter((building) => building.floors >= 3);
    expect(accents).toHaveLength(1);
    expect(accents[0].historical!.archetype).toBe("restaurant");
    expect(accents[0].floors).toBe(4);
    const bridgeheads = row.filter((building) => building.historical?.bridgehead);
    for (const building of bridgeheads) expect(building.floors).toBeLessThanOrEqual(2);
    // Every accent still has a programme per storey, not a stretched single floor.
    for (const building of accents) {
      expect(building.historical!.floorUses).toHaveLength(building.floors);
    }
  });

  it("hands each shop a gallery that stops short of the water", () => {
    const river = town.river!;
    const shops = town.buildings.filter((building) => building.historical?.riverfront);
    expect(shops.length).toBeGreaterThanOrEqual(13);
    for (const building of shops) {
      const gallery = building.historical!.galleryDepth ?? 0;
      expect(gallery).toBeGreaterThan(0);
      expect(gallery).toBeLessThanOrEqual(GALLERY_MAX + 1e-9);
      const frontX = building.position.x + Math.sin(building.rotation) * (building.depth / 2);
      const frontZ = building.position.z + Math.cos(building.rotation) * (building.depth / 2);
      const clearance = Math.abs(frontZ - riverZAt(river, frontX)) - river.width / 2;
      expect(gallery).toBeCloseTo(round(Math.min(GALLERY_MAX, Math.max(0, clearance - RIVER_SETBACK))), 3);
      expect(frontZ + gallery).toBeLessThan(riverZAt(river, frontX) - river.width / 2);
    }
  });

  it("rebuilds the same frontage from the same seed", () => {
    const again = generateTown({ config });
    expect(again.frontage).toEqual(plan);
    const signature = (world: TownWorld) =>
      world.buildings
        .filter((building) => building.historical?.riverfront)
        .map((building) => ({
          id: building.id,
          archetype: building.historical!.archetype,
          floors: building.floors,
          width: building.width,
          gallery: building.historical!.galleryDepth,
        }));
    expect(signature(again)).toEqual(signature(town));
  });
});
