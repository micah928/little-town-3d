import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { cityConfig } from "../../../src/world/city-scale";
import { OCCUPATIONS_BY_ID } from "../../../src/simulation/occupations/occupation-definitions";
import { buildPopulationWorld } from "../../../src/simulation/population-world";

const stage7Town = generateTown({ config: cityConfig("stage7") });
const stage7 = buildPopulationWorld(stage7Town);
const stage6Town = generateTown({ config: cityConfig("stage6") });
const stage6 = buildPopulationWorld(stage6Town);

describe("Stage 7 employment", () => {
  it("hires far more of the grown city than the fixed slots allowed", () => {
    const adults = stage7.residents.filter((resident) => resident.lifeStage === "adult").length;
    expect(adults).toBeGreaterThan(500);
    expect(stage7.employment.slotsTotal).toBeGreaterThanOrEqual(330);
    expect(stage7.employment.employed).toBeGreaterThanOrEqual(300);
    expect(stage7.employment.employed / adults).toBeGreaterThan(0.45);
    expect(stage7.employment.unfilledSlots).toBeLessThan(20);
  });

  it("gives a shop more hands when it has more floor area", () => {
    const workplaceByBuilding = new Map(
      stage7.workplaces.filter((w) => w.buildingId).map((w) => [w.buildingId, w] as const),
    );
    for (const business of stage7.businesses) {
      const workplace = workplaceByBuilding.get(business.buildingId);
      expect(workplace?.capacity, business.id).toBe(business.capacity);
      expect(workplace?.type).toBe(business.type);
    }
    const expanded = stage7.businesses.filter((business) => business.capacity > 4);
    expect(expanded.length, "the busiest shops must hire past the four-post roster").toBeGreaterThan(0);
  });

  it("keeps a steward and three servants in every walled mansion", () => {
    const estates = stage7.workplaces.filter((w) => w.type === "estate");
    const mansions = stage7Town.buildings.filter((b) => b.historical?.archetype === "courtyard-mansion");
    expect(estates).toHaveLength(mansions.length);
    for (const estate of estates) {
      expect(estate.capacity).toBe(4);
      expect(estate.staffIds).toHaveLength(4);
      const staff = estate.staffIds.map((id) => stage7.residents.find((r) => r.id === id));
      expect(staff.map((r) => r?.occupationId).sort()).toEqual([
        "estate-steward",
        "servant",
        "servant",
        "servant",
      ]);
    }
  });

  it("staffs the grown yamen bench and the temple without inventing posts", () => {
    const yamen = stage7.workplaces.find((w) => w.type === "yamen");
    expect(yamen?.capacity).toBe(6);
    const posts = stage7.residents.filter((r) => r.workplaceId === yamen?.id).map((r) => r.occupationId);
    expect(posts.filter((id) => id === "yamen-runner")).toHaveLength(3);
    expect(posts.filter((id) => id === "yamen-clerk")).toHaveLength(2);
    expect(stage7.workplaces.find((w) => w.type === "temple")?.capacity).toBe(3);
    expect(stage7.workplaces.filter((w) => w.type === "street").length).toBeGreaterThan(1);
  });

  it("never hires an occupation the post does not allow", () => {
    const workplaceById = new Map(stage7.workplaces.map((w) => [w.id, w] as const));
    for (const resident of stage7.residents) {
      if (!resident.workplaceId || !resident.occupationId) continue;
      const definition = OCCUPATIONS_BY_ID.get(resident.occupationId);
      const workplace = workplaceById.get(resident.workplaceId);
      expect(definition, resident.occupationId).toBeDefined();
      expect(workplace, resident.workplaceId).toBeDefined();
      expect(definition?.workplaceTypes).toContain(workplace?.type);
    }
  });

  it("leaves the Stage 6 town on its three-two-two roster", () => {
    expect(stage6.workplaces.find((w) => w.type === "yamen")?.capacity).toBe(3);
    expect(stage6.workplaces.find((w) => w.type === "temple")?.capacity).toBe(2);
    expect(stage6.workplaces.filter((w) => w.type === "estate")).toHaveLength(0);
    expect(stage6.workplaces.filter((w) => w.type === "street")).toHaveLength(1);
    for (const business of stage6.businesses) expect(business.capacity).toBeLessThanOrEqual(4);
  });

  it("is deterministic across two builds", () => {
    const again = buildPopulationWorld(generateTown({ config: cityConfig("stage7") }));
    const roster = (world: typeof stage7) =>
      world.residents.map((r) => `${r.id}:${r.occupationId ?? "-"}:${r.workplaceId ?? "-"}`).join("|");
    expect(roster(again)).toBe(roster(stage7));
  });
});
