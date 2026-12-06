import { describe, expect, it } from "vitest";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { buildLocationIndex } from "../../../src/simulation/locations";
import { entryAt } from "../../../src/simulation/schedules";
import { DEFAULT_TOWN_CONFIG } from "../../../src/world/config";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({
  config: { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "little-town-001" },
});
const world = initializeTownSimulation(town, { targetResidents: 100 }).world;
const locations = buildLocationIndex(town);
const residentsById = new Map(world.residents.map((resident) => [resident.id, resident] as const));

describe("街道之外的两处公共建筑", () => {
  it("学堂是真实地点，学童上午在学堂就学", () => {
    expect(locations.schools).toHaveLength(1);
    const school = locations.schools[0];
    const pupils = world.residents.filter((resident) => resident.lifeStage === "child");
    expect(pupils.length).toBeGreaterThan(0);
    for (const pupil of pupils) {
      const schedule = world.schedules.find((candidate) => candidate.residentId === pupil.id)!;
      const morning = entryAt(schedule, 10 * 60);
      expect(morning.activity, pupil.id).toBe("studying");
      expect(morning.locationId, pupil.id).toBe(school);
      // The afternoon still belongs to the street, not to the classroom.
      expect(entryAt(schedule, 16 * 60).locationId).not.toBe(school);
    }
  });

  it("寺庙有香客，僧人当值就在寺里", () => {
    expect(locations.temples).toHaveLength(1);
    const temple = locations.temples[0];
    const monks = world.residents.filter((resident) => resident.occupationId === "monk");
    expect(monks.length).toBeGreaterThan(1);
    for (const monk of monks) {
      const schedule = world.schedules.find((candidate) => candidate.residentId === monk.id)!;
      expect(entryAt(schedule, 9 * 60).locationId).toBe(temple);
    }
    const visitors = world.residents.filter((resident) => {
      if (resident.lifeStage === "child") return false;
      const schedule = world.schedules.find((candidate) => candidate.residentId === resident.id)!;
      return schedule.entries.some((entry) => entry.activity === "praying" && entry.locationId === temple);
    });
    expect(visitors.length, "成年居民中应有进香的人").toBeGreaterThan(3);
    expect(visitors.length).toBeLessThan(world.residents.length);
  });

  it("学童与香客都在步行网里，不是悬空的目的地", () => {
    const school = locations.schools[0];
    const temple = locations.temples[0];
    for (const buildingId of [school, temple]) {
      const building = town.buildings.find((candidate) => candidate.id === buildingId)!;
      const entrance = building.entrance;
      expect(Number.isFinite(entrance.x) && Number.isFinite(entrance.z)).toBe(true);
    }
    const users = world.schedules.filter((schedule) => {
      const resident = residentsById.get(schedule.residentId)!;
      return resident.lifeStage === "child" || schedule.entries.some((entry) => entry.activity === "praying");
    });
    expect(users.length).toBeGreaterThan(0);
    for (const schedule of users) {
      for (const entry of schedule.entries) expect(locations.byId.has(entry.locationId)).toBe(true);
    }
  });
});
