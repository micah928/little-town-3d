import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { cityConfig } from "../../../src/world/city-scale";
import { planVenueDressing } from "../../../src/world/venues/venue-dressing";
import { riverDistance } from "../../../src/world/river/river-geometry";
import type { Building, TownWorld } from "../../../src/world/types";

function insideBuilding(building: Building, x: number, z: number, margin: number): boolean {
  const dx = x - building.position.x;
  const dz = z - building.position.z;
  const cos = Math.cos(-building.rotation);
  const sin = Math.sin(-building.rotation);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return Math.abs(localX) < building.width / 2 + margin && Math.abs(localZ) < building.depth / 2 + margin;
}

function assertClear(world: TownWorld, plan: ReturnType<typeof planVenueDressing>, margin: number) {
  for (const prop of plan.props) {
    const { x, z } = { x: prop.position.x, z: prop.position.z };
    expect(Math.abs(x)).toBeLessThan(world.config.width / 2);
    expect(Math.abs(z)).toBeLessThan(world.config.depth / 2);
    for (const building of world.buildings) {
      expect(insideBuilding(building, x, z, margin)).toBe(false);
      expect(Math.hypot(x - building.entrance.x, z - building.entrance.z)).toBeGreaterThan(1.8);
    }
    // The bank is fair game; the water surface is not.
    if (world.river) expect(riverDistance(world.river, { x, z })).toBeGreaterThan(world.river.width / 2);
  }
}

const stage6 = generateTown({ config: cityConfig("stage6") });
const stage7 = generateTown({ config: cityConfig("stage7") });

describe("venue dressing plan", () => {
  it("is deterministic for the same seed", () => {
    const first = planVenueDressing(stage6);
    const second = planVenueDressing(stage6);
    expect(second).toEqual(first);
    expect(planVenueDressing(stage6, { seed: "other" }).props).not.toEqual(first.props);
  });

  it("keeps props off the buildings, the doorways and the water", () => {
    const plan = planVenueDressing(stage6);
    assertClear(stage6, plan, 0.3);
  });

  it("dresses a representative street and river bank, not just one plaza", () => {
    const plan = planVenueDressing(stage6);
    expect(plan.stats.venues).toBeGreaterThan(40);
    expect(plan.stats.patches).toBeGreaterThanOrEqual(20);
    expect(plan.stats.props).toBeGreaterThanOrEqual(300);
    expect(plan.stats.plants).toBeGreaterThan(80);
    const kinds = new Set(plan.props.map((prop) => prop.kind));
    expect(kinds.has("willow")).toBe(true);
    expect(kinds.has("bench")).toBe(true);
    expect(kinds.has("stone-lantern") || kinds.has("lamp")).toBe(true);
  });

  it("furnishes the temple forecourt instead of leaving bare paving", () => {
    const plan = planVenueDressing(stage6);
    const temple = plan.venues.find((venue) => venue.kind === "temple-court");
    expect(temple).toBeDefined();
    const nearTemple = plan.props.filter(
      (prop) => Math.hypot(prop.position.x - temple!.center.x, prop.position.z - temple!.center.z) < 14,
    );
    const kinds = nearTemple.map((prop) => prop.kind);
    expect(kinds).toContain("incense-burner");
    expect(kinds.filter((kind) => kind === "stone-stele").length).toBeGreaterThanOrEqual(1);
  });

  it("gives the mansions a garden and the quays working rows", () => {
    const plan = planVenueDressing(stage6);
    const kinds = plan.props.map((prop) => prop.kind);
    expect(kinds).toContain("rockery");
    expect(kinds.filter((kind) => kind === "flower-bed").length).toBeGreaterThanOrEqual(6);
    expect(kinds.filter((kind) => kind === "crate").length).toBeGreaterThan(0);
    expect(kinds.filter((kind) => kind === "barrel").length).toBeGreaterThan(0);
  });

  it("steps down to the water on the riverside walks", () => {
    const plan = planVenueDressing(stage6);
    const stairs = plan.props.filter((prop) => prop.kind === "water-stairs");
    expect(stairs.length).toBeGreaterThan(0);
    expect(stairs.length).toBeLessThanOrEqual(6);
    const half = stage6.river!.width / 2;
    for (const stair of stairs) {
      const distance = riverDistance(stage6.river!, stair.position);
      // The stair must sit just outside the channel on the bank itself, which
      // is the one place the obstacle field would refuse for ordinary props.
      expect(distance).toBeGreaterThan(half);
      expect(distance).toBeLessThan(half + 1.6);
    }
  });

  it("keeps the riverside lamps when the light budget is tight", () => {
    // A 1,200-resident town fills the 64-lamp cap, so the bank lamps have to be
    // reserved explicitly or every reflection on the river disappears.
    const plan = planVenueDressing(stage7, { maxLights: 24 });
    expect(plan.lights.length).toBeLessThanOrEqual(24);
    const half = stage7.river!.width / 2;
    const bank = plan.lights.filter((light) => {
      const distance = riverDistance(stage7.river!, light);
      return distance > half - 0.5 && distance <= half + 7;
    });
    expect(bank.length).toBeGreaterThanOrEqual(2);
  });

  it("scales up with the bigger city and stays inside the caps", () => {
    const plan = planVenueDressing(stage7);
    expect(plan.stats.props).toBeGreaterThanOrEqual(300);
    expect(plan.patches.length).toBeLessThanOrEqual(420);
    expect(plan.props.length).toBeLessThanOrEqual(2600);
    expect(plan.lights.length).toBeLessThanOrEqual(64);
    expect(plan.stats.patches).toBe(plan.patches.length);
    expect(new Set(plan.props.map((prop) => prop.id)).size).toBe(plan.props.length);
    for (const light of plan.lights) {
      expect(Number.isFinite(light.x)).toBe(true);
      expect(Number.isFinite(light.z)).toBe(true);
      expect(light.preset).not.toBe("none");
    }
  });
});
