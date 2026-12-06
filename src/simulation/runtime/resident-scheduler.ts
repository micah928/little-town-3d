import type { DailySchedule } from "../schedules/schedule-types";
import type { Resident } from "../residents/resident-types";
import { MINUTES_PER_DAY } from "../clock/clock-types";
import type { ResidentRuntimeState } from "./runtime-types";
import { resolveActivity } from "./activity-resolver";

export interface BoundaryEvent {
  /** Absolute simulated minute the block starts at. */
  totalMinutes: number;
  residentId: string;
  entryId: string;
  minuteOfDay: number;
}

/**
 * Pre-indexes block boundaries so a clock tick costs one lookup per resident
 * instead of a rescan of every schedule.
 */
export class ResidentScheduler {
  private readonly boundaryMinutes: Map<string, number[]>;
  private readonly schedulesById: Map<string, DailySchedule>;
  private readonly byMinute: Map<number, string[]>;

  constructor(residents: Resident[], schedules: DailySchedule[]) {
    this.schedulesById = new Map(schedules.map((s) => [s.residentId, s] as const));
    this.boundaryMinutes = new Map();
    this.byMinute = new Map();
    for (const resident of residents) {
      const schedule = this.schedulesById.get(resident.id);
      if (!schedule) continue;
      const minutes = schedule.entries.map((entry) => entry.startMinute);
      this.boundaryMinutes.set(resident.id, minutes);
      for (const minute of minutes) {
        const list = this.byMinute.get(minute) ?? [];
        list.push(resident.id);
        this.byMinute.set(minute, list);
      }
    }
  }

  /** Residents whose block starts exactly at this minute of day. */
  residentIdsAtBoundary(minuteOfDay: number): string[] {
    return this.byMinute.get(minuteOfDay) ?? [];
  }

  scheduleOf(residentId: string): DailySchedule | undefined {
    return this.schedulesById.get(residentId);
  }

  stateAt(resident: Resident, totalMinutes: number): ResidentRuntimeState | undefined {
    const schedule = this.schedulesById.get(resident.id);
    if (!schedule) return undefined;
    return resolveActivity(resident, schedule, totalMinutes).state;
  }

  /** Every block boundary in (fromExclusive, toInclusive]. */
  eventsBetween(fromExclusive: number, toInclusive: number): BoundaryEvent[] {
    const events: BoundaryEvent[] = [];
    if (toInclusive <= fromExclusive) return events;
    const startDay = Math.floor(fromExclusive / MINUTES_PER_DAY);
    const endDay = Math.floor(toInclusive / MINUTES_PER_DAY);
    for (const [residentId, boundaries] of this.boundaryMinutes) {
      for (let day = startDay; day <= endDay; day++) {
        for (const minuteOfDay of boundaries) {
          const totalMinutes = day * MINUTES_PER_DAY + minuteOfDay;
          if (totalMinutes <= fromExclusive || totalMinutes > toInclusive) continue;
          events.push({
            totalMinutes,
            residentId,
            entryId: `${residentId}-e${String(this.boundaryIndex(boundaries, minuteOfDay)).padStart(2, "0")}`,
            minuteOfDay,
          });
        }
      }
    }
    return events.sort((a, b) => a.totalMinutes - b.totalMinutes || a.residentId.localeCompare(b.residentId));
  }

  private boundaryIndex(boundaries: number[], minuteOfDay: number): number {
    const index = boundaries.indexOf(minuteOfDay);
    return index < 0 ? 0 : index;
  }
}
