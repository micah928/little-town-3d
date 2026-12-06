import { describe, expect, it } from "vitest";
import { cityConfig, STAGE7_SCALE } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";
import { buildPopulationWorld } from "../../../src/simulation/population-world";
import { deriveHousingCapacity, type HousingPlan } from "../../../src/simulation/households/housing-capacity";

const town = generateTown({ config: cityConfig("stage7") });
const plan: HousingPlan = {
  areaPerResident: STAGE7_SCALE.population!.areaPerResident,
  maxHouseholdsPerBuilding: STAGE7_SCALE.population!.maxHouseholdsPerBuilding,
};

describe("Stage 7 city and its population", () => {
  it("builds every frontage lot instead of stopping at the Stage 6 ceiling", () => {
    const stage6 = generateTown({ config: cityConfig("stage6") });
    expect(stage6.buildings.length).toBe(63);
    expect(town.buildings.length).toBeGreaterThan(140);
    expect(town.parcels.length - town.buildings.length).toBeLessThan(15);
    expect(town.buildings.length).toBeLessThanOrEqual(town.parcels.length);
  });

  it("houses 1200 residents with room left for the 1500 stress case", () => {
    const world = buildPopulationWorld(town, {});
    expect(world.residents.length).toBe(1200);
    expect(world.capacityReport.limitedBy).toBe("target");
    expect(world.capacityReport.totalCapacity).toBeGreaterThanOrEqual(1500);
    expect(world.households.length).toBeGreaterThan(200);
    expect(world.capacityReport.residentialBuildings).toBeGreaterThan(140);
  });

  it("fills 1500 when the target asks for it", () => {
    const stressed = buildPopulationWorld(town, { targetResidents: 1500 });
    expect(stressed.residents.length).toBe(1500);
    expect(stressed.capacityReport.limitedBy).toBe("target");
  });

  it("keeps identities unique and every home reference valid", () => {
    const world = buildPopulationWorld(town, {});
    const ids = new Set(world.residents.map((r) => r.id));
    expect(ids.size).toBe(world.residents.length);
    for (const resident of world.residents) expect(resident.id).toMatch(/^res-\d{4,5}$/);
    const buildingIds = new Set(town.buildings.map((b) => b.id));
    const householdIds = new Set(world.households.map((h) => h.id));
    expect(householdIds.size).toBe(world.households.length);
    for (const resident of world.residents) {
      expect(buildingIds.has(resident.homeBuildingId), resident.id).toBe(true);
      expect(householdIds.has(resident.householdId), resident.id).toBe(true);
    }
  });

  it("puts several households under one roof without exceeding the policy", () => {
    const world = buildPopulationWorld(town, {});
    const perBuilding = new Map<string, number>();
    for (const household of world.households) {
      perBuilding.set(household.homeBuildingId, (perBuilding.get(household.homeBuildingId) ?? 0) + 1);
    }
    expect(Math.max(...perBuilding.values())).toBeLessThanOrEqual(plan.maxHouseholdsPerBuilding);
    expect([...perBuilding.values()].filter((count) => count > 1).length).toBeGreaterThan(50);
    for (const household of world.households) {
      expect(household.members.length).toBeGreaterThan(0);
      expect(household.members.length).toBeLessThanOrEqual(6);
      expect(household.householdSize).toBe(household.members.length);
    }
  });

  it("derives capacity from floor area, not from one household per roof", () => {
    const dwellings = town.buildings.filter((b) => deriveHousingCapacity(b, plan).residentialEnabled);
    const total = dwellings.reduce((sum, b) => sum + deriveHousingCapacity(b, plan).maxResidents, 0);
    expect(total).toBeGreaterThanOrEqual(1500);
    const mansion = town.buildings.find((b) => b.historical?.archetype === "courtyard-mansion")!;
    const capacity = deriveHousingCapacity(mansion, plan);
    expect(capacity.householdCapacity).toBeGreaterThan(1);
    expect(capacity.maxResidents).toBeGreaterThan(20);
    // The same building under Stage 6 rules still holds one ten-person household.
    expect(deriveHousingCapacity(mansion).householdCapacity).toBe(1);
    expect(deriveHousingCapacity(mansion).maxResidents).toBe(10);
  });

  it("is deterministic for the same seed", () => {
    const again = generateTown({ config: cityConfig("stage7") });
    const a = buildPopulationWorld(town, {});
    const b = buildPopulationWorld(again, {});
    expect(b.residents.map((r) => r.id + r.name + r.age)).toEqual(a.residents.map((r) => r.id + r.name + r.age));
    expect(b.households.map((h) => h.id + h.homeBuildingId + h.householdSize)).toEqual(
      a.households.map((h) => h.id + h.homeBuildingId + h.householdSize)
    );
  });
});
