import type { ActivityType } from "../schedules/activity-types";
import type { DailySchedule, ScheduleEntry } from "../schedules/schedule-types";

export type TravelState = "not-required" | "pending-navigation" | "arrived";

export interface ResidentRuntimeState {
  residentId: string;
  currentActivity: ActivityType;
  /** Where the resident is considered to be right now (planned, not simulated). */
  currentLocationId: string;
  /** Where the active activity is scheduled to happen. */
  destinationLocationId: string;
  activeScheduleEntryId: string;
  nextActivity: ActivityType;
  nextActivityTime: number;
  travelState: TravelState;
  /** Absolute simulated minute this state was computed for. */
  lastUpdatedAt: number;
}

/** Phase 4 hands these requests to the walker; Stage 3 only emits them. */
export interface ResidentNavigationRequest {
  residentId: string;
  fromLocationId: string;
  toLocationId: string;
  requestedAt: number;
}

export interface ResolvedActivity {
  entry: ScheduleEntry;
  next: ScheduleEntry;
  previous: ScheduleEntry;
  state: ResidentRuntimeState;
}

export interface DailyScheduleLike extends DailySchedule {}
