import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";
import { buildPopulationWorld } from "../../../src/simulation/population-world";
import { OCCUPATIONS_BY_ID } from "../../../src/simulation/occupations";

const town = generateTown({
  config: {
    ...DEFAULT_TOWN_CONFIG,
    seed: "little-town-001",
    stylePreset: "northern-song-bianjing",
  },
});
const world = buildPopulationWorld(town, { targetResidents: 100 });

describe("civic workplaces", () => {
  it("gives the yamen three posts, the school two and the temple two", () => {
    const civic = world.workplaces.filter(
      (workplace) => workplace.type === "yamen" || workplace.type === "school" || workplace.type === "temple"
    );
    expect(civic.map((workplace) => workplace.type).sort()).toEqual(["school", "temple", "yamen"]);
    const capacity = Object.fromEntries(civic.map((workplace) => [workplace.type, workplace.capacity]));
    expect(capacity).toEqual({ yamen: 3, school: 2, temple: 2 });
    for (const workplace of civic) {
      expect(workplace.staffIds, workplace.type + " staff").toHaveLength(workplace.capacity);
      for (const residentId of workplace.staffIds) {
        const resident = world.residents.find((candidate) => candidate.id === residentId);
        expect(resident, residentId).toBeDefined();
        expect(resident!.workplaceId).toBe(workplace.id);
        expect(OCCUPATIONS_BY_ID.has(resident!.occupationId ?? ""), residentId + " occupation").toBe(true);
      }
    }
  });

  it("puts the civic trades on the civic rosters", () => {
    const byType = new Map(
      world.workplaces
        .filter((workplace) => workplace.type === "yamen" || workplace.type === "school" || workplace.type === "temple")
        .map((workplace) => [workplace.type, workplace])
    );
    const roles = (type: "yamen" | "school" | "temple") =>
      byType
        .get(type)!
        .staffIds.map((id) => world.residents.find((resident) => resident.id === id)?.occupationId)
        .sort();
    expect(roles("yamen")).toEqual(["yamen-clerk", "yamen-clerk", "yamen-official"]);
    expect(roles("school")).toEqual(["teacher", "teacher"]);
    expect(roles("temple")).toEqual(["monk", "monk"]);
  });

  it("does not invent a business for a civic workplace", () => {
    const businessBuildings = new Set(world.businesses.map((business) => business.buildingId));
    for (const type of ["yamen", "school", "temple"] as const) {
      const workplace = world.workplaces.find((candidate) => candidate.type === type)!;
      expect(businessBuildings.has(workplace.buildingId!), type).toBe(false);
    }
  });
});