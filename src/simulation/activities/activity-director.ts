import type { ActivityType } from "../schedules/activity-types";
import { entryAt, type DailySchedule, type ScheduleEntry } from "../schedules/schedule-types";
import type { LocationIndex } from "../locations";
import type { Resident } from "../residents/resident-types";
import type { VenueOccupancy } from "./venue-occupancy";

export type ActivityPhase = "at-home" | "at-work" | "visiting" | "travelling" | "waiting";

/** Where a resident is meant to be in one block of their day. */
export interface ActivityGoal {
  entryId: string;
  activity: ActivityType;
  locationId: string;
  /** True when the scheduled venue was full and another one took them in. */
  rerouted: boolean;
}

export interface ActivitySummary {
  total: number;
  atHome: number;
  atWork: number;
  visiting: number;
  travelling: number;
  waiting: number;
  byActivity: Partial<Record<ActivityType, number>>;
  venueSeats: number;
  venueSeated: number;
}

export interface ActivityDirectorInput {
  seed: string;
  locations: LocationIndex;
  schedulesByResidentId: Map<string, DailySchedule>;
  residentsById: Map<string, Resident>;
  /** workplace id → the building or street it occupies. */
  workplaceLocations: Map<string, string>;
  occupancy: VenueOccupancy;
}

interface CacheEntry {
  entryId: string;
  goal: ActivityGoal | null;
}

/**
 * Turns the schedule into a concrete, capacity-checked goal. The schedule says
 * "a teahouse at nine"; this says which one, or that every teahouse was full and
 * the resident stays put. It owns no movement: the pedestrian system walks the
 * trip and reports departures and arrivals back here.
 *
 * Seats are only held once a resident actually leaves (see noteDeparted), so a
 * trip planned ninety minutes ahead cannot block a table someone else is using.
 */
export class ActivityDirector {
  private readonly seed: string;
  private readonly locations: LocationIndex;
  private readonly schedules: Map<string, DailySchedule>;
  private readonly residents: Map<string, Resident>;
  private readonly workplaceLocations: Map<string, string>;
  private readonly occupancy: VenueOccupancy;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly held = new Map<string, string>();
  private readonly travelling = new Set<string>();

  constructor(input: ActivityDirectorInput) {
    this.seed = input.seed;
    this.locations = input.locations;
    this.schedules = input.schedulesByResidentId;
    this.residents = input.residentsById;
    this.workplaceLocations = input.workplaceLocations;
    this.occupancy = input.occupancy;
  }

  /** Goal for the block the resident is in right now; null means every venue was full. */
  goalFor(residentId: string, minuteOfDay: number): ActivityGoal | null {
    const schedule = this.schedules.get(residentId);
    const resident = this.residents.get(residentId);
    if (!schedule || !resident) return null;
    return this.goalForEntry(resident, entryAt(schedule, minuteOfDay));
  }

  /** Goal for a named block, used by the planner for the block still to come. */
  goalForEntry(resident: Resident, entry: ScheduleEntry): ActivityGoal | null {
    const cached = this.cache.get(resident.id);
    if (cached && cached.entryId === entry.id) return cached.goal;
    const goal = this.resolveGoal(resident, entry);
    this.cache.set(resident.id, { entryId: entry.id, goal });
    return goal;
  }

  /** Drops a seat held for a block the resident has already left. */
  sync(residentId: string, minuteOfDay: number): void {
    const schedule = this.schedules.get(residentId);
    if (!schedule) return;
    const entry = entryAt(schedule, minuteOfDay);
    const heldEntry = this.held.get(residentId);
    if (heldEntry && heldEntry !== entry.id) {
      this.occupancy.release(residentId);
      this.held.delete(residentId);
    }
  }

  noteDeparted(residentId: string, goal: ActivityGoal): void {
    this.travelling.add(residentId);
    if (this.venuesFor(goal.locationId).length === 0) return;
    if (this.occupancy.occupy(goal.locationId, residentId)) {
      this.held.set(residentId, goal.entryId);
    }
  }

  noteArrived(residentId: string): void {
    this.travelling.delete(residentId);
  }

  /** A resident who stopped walking short of the goal gives the seat back. */
  noteStopped(residentId: string): void {
    this.travelling.delete(residentId);
    this.occupancy.release(residentId);
    this.held.delete(residentId);
  }

  phaseOf(residentId: string, minuteOfDay: number, currentLocationId: string | null): ActivityPhase {
    if (this.travelling.has(residentId)) return "travelling";
    const goal = this.goalFor(residentId, minuteOfDay);
    if (!goal || currentLocationId === null) return "waiting";
    const resident = this.residents.get(residentId);
    if (resident && currentLocationId === resident.homeBuildingId) return "at-home";
    if (resident?.workplaceId) {
      const workLocation = this.workplaceLocations.get(resident.workplaceId);
      if (workLocation && currentLocationId === workLocation) return "at-work";
    }
    return "visiting";
  }

  summary(minuteOfDay: number): ActivitySummary {
    const summary: ActivitySummary = {
      total: 0,
      atHome: 0,
      atWork: 0,
      visiting: 0,
      travelling: 0,
      waiting: 0,
      byActivity: {},
      venueSeats: this.occupancy.totalCapacity(),
      venueSeated: this.occupancy.totalSeated(),
    };
    for (const resident of this.residents.values()) {
      const schedule = this.schedules.get(resident.id);
      if (!schedule) continue;
      const entry = entryAt(schedule, minuteOfDay);
      const goal = this.goalFor(resident.id, minuteOfDay);
      summary.total += 1;
      summary.byActivity[entry.activity] = (summary.byActivity[entry.activity] ?? 0) + 1;
      if (this.travelling.has(resident.id)) {
        summary.travelling += 1;
      } else if (!goal) {
        summary.waiting += 1;
      } else if (goal.locationId === resident.homeBuildingId) {
        summary.atHome += 1;
      } else if (resident.workplaceId && goal.locationId === this.workplaceLocations.get(resident.workplaceId)) {
        summary.atWork += 1;
      } else {
        summary.visiting += 1;
      }
    }
    return summary;
  }

  occupancyTotals(): { seats: number; seated: number } {
    return { seats: this.occupancy.totalCapacity(), seated: this.occupancy.totalSeated() };
  }

  release(residentId: string): void {
    this.occupancy.release(residentId);
    this.cache.delete(residentId);
    this.held.delete(residentId);
    this.travelling.delete(residentId);
  }

  private resolveGoal(resident: Resident, entry: ScheduleEntry): ActivityGoal | null {
    const venues = this.venuesFor(entry.locationId);
    if (venues.length === 0) {
      return { entryId: entry.id, activity: entry.activity, locationId: entry.locationId, rerouted: false };
    }
    const home = this.locations.byId.get(resident.homeBuildingId)?.position ?? { x: 0, z: 0 };
    const sorted = [...venues].sort((a, b) => {
      const pa = this.locations.byId.get(a)?.position;
      const pb = this.locations.byId.get(b)?.position;
      const da = pa ? Math.hypot(pa.x - home.x, pa.z - home.z) : Number.POSITIVE_INFINITY;
      const db = pb ? Math.hypot(pb.x - home.x, pb.z - home.z) : Number.POSITIVE_INFINITY;
      return da - db || a.localeCompare(b);
    });
    const venueId = this.occupancy.pick(sorted, `${this.seed}:venue:${resident.id}:${entry.id}`);
    if (!venueId) return null;
    return { entryId: entry.id, activity: entry.activity, locationId: venueId, rerouted: venueId !== entry.locationId };
  }

  /**
   * Which places can serve this block. Only leisure venues are metered: a tea
   * house table is a real seat, while a classroom is a training figure the school
   * brief already flags as too small for the town's children.
   */
  private venuesFor(locationId: string): string[] {
    const pool = (ids: string[]): string[] => (ids.includes(locationId) ? ids : []);
    return [
      ...pool(this.locations.teahouses),
      ...pool(this.locations.restaurants),
      ...pool(this.locations.temples),
    ];
  }
}
