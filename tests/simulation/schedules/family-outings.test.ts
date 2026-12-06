import { describe, expect, it } from "vitest";
import { generateTown } from "../../../src/world/generation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateHouseholds } from "../../../src/simulation/households/household-generator";
import { buildLocationIndex } from "../../../src/simulation/locations";
import { generateSchedules } from "../../../src/simulation/schedules/schedule-generator";
import { applyFamilyOutings, type FamilyOuting } from "../../../src/simulation/schedules/family-outings";
import type { DailySchedule } from "../../../src/simulation/schedules/schedule-types";

const WORK_ACTIVITIES = new Set(["working", "crafting", "selling", "transporting_goods", "studying"]);

const town = generateTown({ config: cityConfig("stage7") });
const population = town.config.population;
if (!population) throw new Error("stage7 town must carry a housing policy");
const seed = `${town.seed}:population`;
const households = generateHouseholds({
  seed,
  buildings: town.buildings,
  targetResidents: population.targetPopulation,
  plan: { areaPerResident: population.areaPerResident, maxHouseholdsPerBuilding: population.maxHouseholdsPerBuilding },
});
const locations = buildLocationIndex(town);
const baseSchedules = generateSchedules({ seed, residents: households.residents, locations });

function cloneSchedules(schedules: readonly DailySchedule[]): DailySchedule[] {
  return schedules.map((schedule) => ({
    ...schedule,
    entries: schedule.entries.map((entry) => ({ ...entry })),
  }));
}

function run(): { outings: FamilyOuting[]; schedules: DailySchedule[] } {
  const schedules = cloneSchedules(baseSchedules);
  const outings = applyFamilyOutings({ seed, households: households.households, locations, schedules });
  return { outings, schedules };
}

describe("合家外出", () => {
  const first = run();
  const second = run();

  it("约三分之一的家庭在同一时段去同一家酒楼或茶坊", () => {
    expect(first.outings.length).toBeGreaterThan(15);
    expect(first.outings.length).toBeLessThan(households.households.length);
    for (const outing of first.outings) {
      expect(outing.memberIds.length).toBeGreaterThanOrEqual(2);
      expect(["restaurant", "teahouse"]).toContain(outing.venue);
      expect(outing.endMinute - outing.startMinute).toBe(90);
      expect(outing.startMinute).toBeGreaterThanOrEqual(11 * 60 + 30);
      expect(outing.startMinute).toBeLessThanOrEqual(12 * 60 + 30);
    }
  });

  it("每位成员在同一时间出现在同一家店里，且都真的属于这一户", () => {
    const schedules = new Map(first.schedules.map((schedule) => [schedule.residentId, schedule]));
    const householdById = new Map(households.households.map((household) => [household.id, household]));
    for (const outing of first.outings) {
      const household = householdById.get(outing.householdId);
      expect(household).toBeDefined();
      const memberIds = new Set(household?.members.map((member) => member.residentId) ?? []);
      for (const residentId of outing.memberIds) {
        expect(memberIds.has(residentId)).toBe(true);
        const schedule = schedules.get(residentId);
        const entry = schedule?.entries.find(
          (candidate) => candidate.startMinute <= outing.startMinute && candidate.endMinute > outing.startMinute,
        );
        expect(entry?.locationId).toBe(outing.locationId);
        expect(["eating", "socializing"]).toContain(entry?.activity);
      }
    }
  });

  it("只改居家吃饭与闲坐，班次与学堂不动，日程边界也不动", () => {
    for (const resident of households.residents) {
      const before = baseSchedules.find((schedule) => schedule.residentId === resident.id);
      const after = first.schedules.find((schedule) => schedule.residentId === resident.id);
      if (!before || !after) throw new Error("schedule missing");
      expect(after.entries.map((entry) => [entry.startMinute, entry.endMinute])).toEqual(
        before.entries.map((entry) => [entry.startMinute, entry.endMinute]),
      );
      for (let index = 0; index < before.entries.length; index++) {
        if (!WORK_ACTIVITIES.has(before.entries[index].activity)) continue;
        expect(after.entries[index].activity).toBe(before.entries[index].activity);
        expect(after.entries[index].locationId).toBe(before.entries[index].locationId);
      }
    }
  });

  it("同种子重跑得到同一批外出，且第一次生成的原表没有被改动", () => {
    expect(second.outings).toEqual(first.outings);
    expect(second.schedules).toEqual(first.schedules);
    const untouched = generateSchedules({ seed, residents: households.residents, locations });
    expect(untouched).toEqual(baseSchedules);
  });
});
