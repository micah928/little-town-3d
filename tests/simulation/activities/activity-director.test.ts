import { describe, expect, it } from "vitest";
import { ActivityDirector } from "../../../src/simulation/activities/activity-director";
import { VenueOccupancy } from "../../../src/simulation/activities/venue-occupancy";
import { buildLocationIndex } from "../../../src/simulation/locations";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { entryAt } from "../../../src/simulation/schedules";
import { buildVenueIndex } from "../../../src/simulation/venues/venue-capacity";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";

const town = generateTown({ config: cityConfig("stage7") });
const simulation = initializeTownSimulation(town);
const world = simulation.world;
const locations = buildLocationIndex(town);
const residentsById = new Map(world.residents.map((resident) => [resident.id, resident] as const));
const schedules = new Map(world.schedules.map((schedule) => [schedule.residentId, schedule] as const));
const venues = buildVenueIndex(town, world.workplaces);

function makeDirector(): { director: ActivityDirector; occupancy: VenueOccupancy } {
  const occupancy = new VenueOccupancy(new Map([...venues].map(([id, venue]) => [id, venue.guests])));
  const director = new ActivityDirector({
    seed: town.config.seed,
    locations,
    schedulesByResidentId: schedules,
    residentsById,
    workplaceLocations: new Map(world.workplaces.map((workplace) => [workplace.id, workplace.locationId])),
    occupancy,
  });
  return { director, occupancy };
}

describe("活动调度：座位与目的地", () => {
  it("座位是真实上限，坐满即拒、离开即释放", () => {
    const occupancy = new VenueOccupancy(new Map([["bldg-y", 2]]));
    expect(occupancy.occupy("bldg-y", "res-1")).toBe(true);
    expect(occupancy.occupy("bldg-y", "res-2")).toBe(true);
    expect(occupancy.occupy("bldg-y", "res-3")).toBe(false);
    expect(occupancy.seated("bldg-y")).toBe(2);
    occupancy.release("res-1");
    expect(occupancy.remaining("bldg-y")).toBe(1);
    expect(occupancy.occupy("bldg-y", "res-3")).toBe(true);
    // 换一家必须先退掉原来的座位，不能一个人占两处
    expect(occupancy.venueOf("res-3")).toBe("bldg-y");
    expect(occupancy.totalSeated()).toBe(2);
  });

  it("每家茶坊的座位都来自场所容量，不是拍脑袋的数字", () => {
    const teahouses = locations.teahouses;
    expect(teahouses.length).toBeGreaterThan(3);
    for (const buildingId of teahouses) {
      const venue = venues.get(buildingId);
      expect(venue, buildingId).toBeDefined();
      expect(venue!.guests).toBeGreaterThan(0);
    }
  });

  it("一千二百人都有真实目的地，且不挤同一家茶坊", () => {
    const { director } = makeDirector();
    const minuteOfDay = 15 * 60;
    const goals = new Map<string, number>();
    let venueBound = 0;
    for (const resident of world.residents) {
      const goal = director.goalFor(resident.id, minuteOfDay);
      expect(goal, resident.id).not.toBeNull();
      expect(locations.byId.has(goal!.locationId), `${resident.id} → ${goal!.locationId}`).toBe(true);
      const pool = [...locations.teahouses, ...locations.restaurants, ...locations.temples];
      if (!pool.includes(goal!.locationId)) continue;
      venueBound += 1;
      goals.set(goal!.locationId, (goals.get(goal!.locationId) ?? 0) + 1);
    }
    expect(venueBound).toBeGreaterThan(200);
    expect(goals.size).toBeGreaterThan(5);
    const largest = Math.max(...goals.values());
    expect(largest).toBeLessThan(venueBound * 0.5);
  });

  it("所有带座位的场所都满时，居民留在原地而不是凭空进店", () => {
    const { director, occupancy } = makeDirector();
    let fake = 0;
    for (const [buildingId, venue] of venues) {
      for (let seat = 0; seat < venue.guests; seat++) {
        occupancy.occupy(buildingId, `probe-${fake++}`);
      }
    }
    const midnight = 15 * 60;
    const seatedBound = world.residents.filter((resident) => {
      const schedule = schedules.get(resident.id)!;
      const entry = entryAt(schedule, midnight);
      return [...locations.teahouses, ...locations.restaurants, ...locations.temples].includes(entry.locationId);
    });
    expect(seatedBound.length).toBeGreaterThan(0);
    for (const resident of seatedBound) {
      expect(director.goalFor(resident.id, midnight), resident.id).toBeNull();
    }
  });

  it("目标是确定性的，同一分钟两次派发完全一致", () => {
    const a = makeDirector().director;
    const b = makeDirector().director;
    for (const resident of world.residents.slice(0, 120)) {
      const first = a.goalFor(resident.id, 9 * 60);
      const second = b.goalFor(resident.id, 9 * 60);
      expect(first).toEqual(second);
    }
  });

  it("摘要与日程自洽：总数、活动分布、座位占用", () => {
    const { director } = makeDirector();
    const summary = director.summary(12 * 60);
    expect(summary.total).toBe(world.residents.length);
    const byActivity = Object.values(summary.byActivity).reduce((sum, value) => sum + (value ?? 0), 0);
    expect(byActivity).toBe(summary.total);
    expect(summary.atHome + summary.atWork + summary.visiting + summary.travelling + summary.waiting).toBe(summary.total);
    expect(summary.venueSeats).toBeGreaterThan(0);
    expect(summary.venueSeated).toBe(0);
  });
});
