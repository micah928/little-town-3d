import type { SimulationTime } from "../clock/clock-types";
import type { CalendarSnapshot } from "../calendar/calendar-types";
import type { AlmanacSnapshot } from "../almanac/almanac-types";
import type { WeatherSnapshot } from "../weather/weather-types";
import type { CityEventSnapshot } from "../events/event-types";
import type { FestivalPresentationState } from "../events/festival-presentation";
import type { RiverOperationsPolicy } from "../events/river-operations";
import type { MarketStallSnapshot } from "../events/stall-system";
import type { EcologySnapshot } from "../ecology/ecology-types";
import type { ActivityType } from "../schedules/activity-types";
import type { BusinessOpeningStatus } from "../occupations/business-types";
import type { CrowdStats } from "../pedestrians/crowd-stats";
import type { TravelState } from "./runtime-types";
import type { LifeEvent } from "../life/life-event-log";

export interface ResidentScheduleLine {
  entryId: string;
  startMinute: number;
  endMinute: number;
  activity: ActivityType;
  activityLabel: string;
  locationId: string;
  locationLabel: string;
  description: string;
  active: boolean;
}

export interface ResidentFamilyLine {
  residentId: string;
  name: string;
  relation: string;
  age: number;
}

export interface ResidentSnapshot {
  id: string;
  name: string;
  age: number;
  lifeStage: string;
  occupationId?: string;
  occupationName: string;
  householdId: string;
  householdName: string;
  homeBuildingId: string;
  homeLabel: string;
  workplaceId?: string;
  workplaceLabel?: string;
  currentActivity: ActivityType;
  currentActivityLabel: string;
  currentLocationId: string;
  currentLocationLabel: string;
  destinationLocationId: string;
  destinationLabel: string;
  travelState: TravelState;
  nextActivity: ActivityType;
  nextActivityLabel: string;
  nextActivityMinute: number;
  nextActivityClock: string;
  /** Where the walker physically stands; absent when the network has no agent. */
  position?: { x: number; z: number };
  /** Last point of the route in progress, i.e. the door being walked to. */
  targetPoint?: { x: number; z: number };
  /** Metres still to walk on the current route. */
  pathRemaining?: number;
  pathLength?: number;
  movementState?: string;
  /** Relationship of the conversation this resident stands in, if any. */
  interactionKind?: string;
  interactionLabel?: string;
  blockId?: string;
  parcelId?: string;
  schedule: ResidentScheduleLine[];
  family: ResidentFamilyLine[];
}

export interface BusinessSnapshot {
  id: string;
  name: string;
  buildingId: string;
  type: string;
  status: BusinessOpeningStatus;
  statusLabel: string;
  staffCount: number;
  onDutyCount: number;
  ownerNames: string[];
  openMinute: number;
  closeMinute: number;
}

export interface BuildingActivityStats {
  buildingId: string;
  /** People whose active schedule block points here. */
  plannedPeople: number;
  staffCount: number;
  onDutyCount: number;
  nextActivityMinute?: number;
  occupied: boolean;
  residentIds: string[];
}

export interface ResidentListRow {
  id: string;
  name: string;
  age: number;
  lifeStage: string;
  occupationId?: string;
  occupationName: string;
  activity: ActivityType;
  activityLabel: string;
  locationLabel: string;
  destinationLabel: string;
  travelState: TravelState;
  householdName: string;
}

/** A place a group of residents has stopped at, busiest first. */
export interface GatheringSpot {
  locationId: string;
  label: string;
  count: number;
}

export interface TownSimulationSnapshot {
  time: SimulationTime;
  /** Calendar date, season, solar term and the next observance. */
  calendar?: CalendarSnapshot;
  /** The almanac reading behind the calendar: 干支, 农历, 节气, 日出日落. */
  almanac?: AlmanacSnapshot;
  /** Current sky, temperature and how long it holds. */
  weather?: WeatherSnapshot;
  /** Planned and running city events, plus venue reservations. */
  events?: CityEventSnapshot;
  /** Temporary stalls standing for the running market events. */
  stalls?: MarketStallSnapshot[];
  /** What the ecology layer measured, and what it booked because of it. */
  ecology?: EcologySnapshot;
  /** Observances that are preparing, active or opening soon. */
  festivalPresentation?: readonly FestivalPresentationState[];
  /** The single river policy: ice, festival closure, night reduction or normal. */
  riverPolicy?: RiverOperationsPolicy;
  population: number;
  households: number;
  employed: number;
  activityCounts: Record<ActivityType, number>;
  workingResidents: number;
  restingResidents: number;
  pendingTravelResidents: number;
  businessStats: BusinessSnapshot[];
  /** Walker/venue/conversation totals; absent before the pedestrian system exists. */
  crowd?: CrowdStats;
  gatherings?: GatheringSpot[];
  /** Recent visible city events, newest first. */
  lifeEvents?: LifeEvent[];
  selectedResident?: ResidentSnapshot;
}
