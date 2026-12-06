import type { Household } from "../households/household-types";
import type { RelationLink } from "../households/household-relations";
import type { LocationIndex } from "../locations";
import { locationLabel } from "../locations";
import type { Business, Workplace } from "../occupations/business-types";
import { openingStatus } from "../occupations/business-types";
import { occupationName } from "../occupations/occupation-definitions";
import type { Resident } from "../residents/resident-types";
import { activityLabel, type ActivityType } from "../schedules/activity-types";
import type { DailySchedule } from "../schedules/schedule-types";
import { formatClockTime, toSimulationTime, type SimulationTime } from "../clock/clock-types";
import type { ResidentNavigationRuntime } from "../pedestrians/pedestrian-types";
import type { CrowdStats } from "../pedestrians/crowd-stats";
import type { CalendarSnapshot } from "../calendar/calendar-types";
import type { AlmanacSnapshot } from "../almanac/almanac-types";
import type { WeatherSnapshot } from "../weather/weather-types";
import type { CityEventSnapshot } from "../events/event-types";
import type { FestivalPresentationState } from "../events/festival-presentation";
import type { RiverOperationsPolicy } from "../events/river-operations";
import type { MarketStallSnapshot } from "../events/stall-system";
import type { EcologySnapshot } from "../ecology/ecology-types";
import type { LifeEvent } from "../life/life-event-log";
import { SOCIAL_LABELS, type SocialKind } from "../social/social-types";
import type { ResidentRuntimeState } from "./runtime-types";
import type {
  BuildingActivityStats,
  BusinessSnapshot,
  ResidentFamilyLine,
  ResidentListRow,
  ResidentSnapshot,
  TownSimulationSnapshot,
} from "./simulation-snapshot-types";

export interface SnapshotSources {
  time: SimulationTime;
  minuteOfDay: number;
  residents: Resident[];
  households: Household[];
  businesses: Business[];
  workplaces: Workplace[];
  schedules: Map<string, DailySchedule>;
  states: Map<string, ResidentRuntimeState>;
  relations: Map<string, RelationLink[]>;
  locations: LocationIndex;
  residentsById: Map<string, Resident>;
  householdById: Map<string, Household>;
  workplaceById: Map<string, Workplace>;
  /** Stage 4 walkers are the only authority on where a resident physically stands. */
  navigation?: { navigationRuntime(residentId: string): ResidentNavigationRuntime | undefined };
  /** Route in progress, for the detail panel's remaining distance and end point. */
  route?: (residentId: string) => { remainingDistance: number; currentPoint: { x: number; z: number }; end: { x: number; z: number } | undefined } | undefined;
  /** Live crowd totals; absent before the walkers exist. */
  crowd?: () => CrowdStats;
  gatherings?: () => { locationId: string; count: number }[];
  lifeEvents?: () => LifeEvent[];
  /** Relationship a resident currently stands in, if any. */
  socialKind?: (residentId: string) => SocialKind | undefined;
  /** Buildings, so a resident can be placed on a block and parcel. */
  buildings?: readonly { id: string; blockId: string; parcelId: string }[];
  /** Calendar date, season and next observance for the snapshot minute. */
  calendar?: CalendarSnapshot;
  /** 干支, 农历, 节气 and sunrise/sunset for the snapshot minute. */
  almanac?: AlmanacSnapshot;
  /** Sky, temperature and remaining minutes at the snapshot minute. */
  weather?: WeatherSnapshot;
  /** Event windows and their venue reservations at the snapshot minute. */
  events?: CityEventSnapshot;
  stalls?: MarketStallSnapshot[];
  ecology?: EcologySnapshot;
  festivalPresentation?: readonly FestivalPresentationState[];
  riverPolicy?: RiverOperationsPolicy;
}

/**
 * Fold the walker's real position back into the schedule-derived runtime state.
 *
 * The resolver only knows schedule blocks, so without this a resident who has
 * already walked home keeps reporting the workplace until the next block starts.
 */
export function reconcileState(state: ResidentRuntimeState, navigation: SnapshotSources["navigation"]): ResidentRuntimeState {
  const runtime = navigation?.navigationRuntime(state.residentId);
  if (!runtime) return state;
  if (runtime.navigationState === "moving" || runtime.navigationState === "requested" || runtime.navigationState === "planning") {
    // Walking now: the schedule block is still running, but the destination and
    // the travel flag must describe the trip in progress, not the block.
    return {
      ...state,
      currentLocationId: runtime.currentLocationId ?? state.currentLocationId,
      destinationLocationId: runtime.destinationLocationId ?? state.destinationLocationId,
      travelState: "pending-navigation",
    };
  }
  if (runtime.navigationState !== "arrived" || !runtime.currentLocationId) return state;
  const here = runtime.currentLocationId;
  if (here === state.currentLocationId) {
    return state.travelState === "arrived" ? state : { ...state, travelState: "arrived" };
  }
  return {
    ...state,
    currentLocationId: here,
    travelState: here === state.destinationLocationId ? "arrived" : state.travelState,
  };
}

const STATUS_LABELS = { closed: "未开门", open: "营业中", paused: "暂停营业", closing: "将开张" } as const;

export function emptyActivityCounts(): Record<ActivityType, number> {
  return {
    sleeping: 0, waking: 0, eating: 0, working: 0, shopping: 0, socializing: 0, resting: 0,
    visiting: 0, transporting_goods: 0, selling: 0, crafting: 0, family_time: 0,
    entertainment: 0, praying: 0, studying: 0, idle: 0,
  };
}

export function buildResidentSnapshot(sources: SnapshotSources, residentId: string): ResidentSnapshot | undefined {
  const resident = sources.residentsById.get(residentId);
  const rawState = sources.states.get(residentId);
  const schedule = sources.schedules.get(residentId);
  if (!resident || !rawState || !schedule) return undefined;
  const state = reconcileState(rawState, sources.navigation);
  const household = sources.householdById.get(resident.householdId);
  const line = (entryId: string) => entryId === state.activeScheduleEntryId;
  const runtime = sources.navigation?.navigationRuntime(residentId);
  const route = sources.route?.(residentId);
  const kind = sources.socialKind?.(residentId);
  const home = sources.buildings?.find((building) => building.id === resident.homeBuildingId);

  return {
    id: resident.id,
    name: resident.name,
    age: resident.age,
    lifeStage: resident.lifeStage,
    occupationId: resident.occupationId,
    occupationName: occupationName(resident.occupationId),
    householdId: resident.householdId,
    householdName: household?.name ?? resident.householdId,
    homeBuildingId: resident.homeBuildingId,
    homeLabel: locationLabel(sources.locations, resident.homeBuildingId),
    workplaceId: resident.workplaceId,
    workplaceLabel: resident.workplaceId ? locationLabel(sources.locations, resident.workplaceId) : undefined,
    currentActivity: state.currentActivity,
    currentActivityLabel: activityLabel(state.currentActivity),
    currentLocationId: state.currentLocationId,
    currentLocationLabel: locationLabel(sources.locations, state.currentLocationId),
    destinationLocationId: state.destinationLocationId,
    destinationLabel: locationLabel(sources.locations, state.destinationLocationId),
    travelState: state.travelState,
    nextActivity: state.nextActivity,
    nextActivityLabel: activityLabel(state.nextActivity),
    nextActivityMinute: state.nextActivityTime,
    nextActivityClock: formatClockTime(toSimulationTime(state.nextActivityTime)),
    position: route ? { ...route.currentPoint } : undefined,
    targetPoint: route?.end ? { ...route.end } : undefined,
    pathRemaining: route?.remainingDistance,
    pathLength: runtime?.totalDistance,
    movementState: runtime?.navigationState,
    interactionKind: kind,
    interactionLabel: kind ? SOCIAL_LABELS[kind] : undefined,
    blockId: home?.blockId,
    parcelId: home?.parcelId,
    schedule: schedule.entries.map((entry) => ({
      entryId: entry.id,
      startMinute: entry.startMinute,
      endMinute: entry.endMinute,
      activity: entry.activity,
      activityLabel: activityLabel(entry.activity),
      locationId: entry.locationId,
      locationLabel: locationLabel(sources.locations, entry.locationId),
      description: entry.description,
      active: line(entry.id),
    })),
    family: familyOf(sources, resident, household),
  };
}

function familyOf(sources: SnapshotSources, resident: Resident, household: Household | undefined): ResidentFamilyLine[] {
  const links = sources.relations.get(resident.id) ?? [];
  const lines: ResidentFamilyLine[] = links.map((link) => {
    const other = sources.residentsById.get(link.residentId);
    return {
      residentId: link.residentId,
      name: other?.name ?? link.residentId,
      relation: link.label,
      age: other?.age ?? 0,
    };
  });
  if (household && lines.length === 0) {
    return household.members
      .filter((m) => m.residentId !== resident.id)
      .map((m) => {
        const other = sources.residentsById.get(m.residentId);
        return { residentId: m.residentId, name: other?.name ?? m.residentId, relation: m.relationToHead, age: other?.age ?? 0 };
      });
  }
  return lines;
}

export function buildResidentRows(sources: SnapshotSources): ResidentListRow[] {
  return sources.residents
    .map((resident) => {
      const rawState = sources.states.get(resident.id);
      const state = rawState ? reconcileState(rawState, sources.navigation) : undefined;
      const household = sources.householdById.get(resident.householdId);
      return {
        id: resident.id,
        name: resident.name,
        age: resident.age,
        lifeStage: resident.lifeStage,
        occupationId: resident.occupationId,
        occupationName: occupationName(resident.occupationId),
        activity: state?.currentActivity ?? "idle",
        activityLabel: activityLabel(state?.currentActivity ?? "idle"),
        locationLabel: state ? locationLabel(sources.locations, state.currentLocationId) : "",
        destinationLabel: state ? locationLabel(sources.locations, state.destinationLocationId) : "",
        travelState: state?.travelState ?? "not-required",
        householdName: household?.name ?? resident.householdId,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export function buildBusinessSnapshots(sources: SnapshotSources): BusinessSnapshot[] {
  return sources.businesses
    .map((business) => {
      const workplace = sources.workplaces.find((w) => w.buildingId === business.buildingId);
      const staffIds = workplace?.staffIds ?? [];
      const onDuty = staffIds.filter((id) => {
        const state = sources.states.get(id);
        return state?.currentActivity === "working" || state?.currentActivity === "selling" || state?.currentActivity === "crafting";
      });
      const hours = business.openingHours[0];
      const status = openingStatus(business.openingHours, sources.minuteOfDay);
      return {
        id: business.id,
        name: business.name,
        buildingId: business.buildingId,
        type: business.type,
        status,
        statusLabel: STATUS_LABELS[status],
        staffCount: staffIds.length,
        onDutyCount: onDuty.length,
        ownerNames: business.ownerIds.map((id) => sources.residentsById.get(id)?.name ?? id),
        openMinute: hours.openMinute,
        closeMinute: hours.closeMinute,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function buildBuildingStats(sources: SnapshotSources, buildingId: string): BuildingActivityStats {
  const workplace = sources.workplaces.find((w) => w.buildingId === buildingId);
  const staffIds = workplace?.staffIds ?? [];
  const planned = sources.residents.filter((resident) => {
    const state = sources.states.get(resident.id);
    return state?.destinationLocationId === buildingId;
  });
  const onDuty = staffIds.filter((id) => {
    const state = sources.states.get(id);
    return state?.currentActivity === "working" || state?.currentActivity === "selling" || state?.currentActivity === "crafting";
  });
  const next = planned
    .map((resident) => sources.states.get(resident.id)?.nextActivityTime)
    .filter((minute): minute is number => typeof minute === "number")
    .sort((a, b) => a - b)[0];
  const household = sources.households.find((h) => h.homeBuildingId === buildingId);
  return {
    buildingId,
    plannedPeople: Math.max(planned.length, household?.householdSize ?? 0),
    staffCount: staffIds.length,
    onDutyCount: onDuty.length,
    nextActivityMinute: next,
    occupied: planned.length > 0 || staffIds.length > 0 || Boolean(household),
    residentIds: planned.map((r) => r.id).sort(),
  };
}

export function buildTownSnapshot(sources: SnapshotSources, selectedResidentId?: string): TownSimulationSnapshot {
  const counts = emptyActivityCounts();
  let working = 0;
  let resting = 0;
  let pending = 0;
  for (const rawState of sources.states.values()) {
    const state = reconcileState(rawState, sources.navigation);
    counts[state.currentActivity] = (counts[state.currentActivity] ?? 0) + 1;
    if (state.currentActivity === "working" || state.currentActivity === "crafting" || state.currentActivity === "selling" || state.currentActivity === "transporting_goods") {
      working++;
    }
    if (state.currentActivity === "resting" || state.currentActivity === "sleeping") resting++;
    if (state.travelState === "pending-navigation") pending++;
  }
  return {
    time: sources.time,
    calendar: sources.calendar,
    almanac: sources.almanac,
    weather: sources.weather,
    events: sources.events,
    stalls: sources.stalls,
    ecology: sources.ecology,
    festivalPresentation: sources.festivalPresentation,
    riverPolicy: sources.riverPolicy,
    population: sources.residents.length,
    households: sources.households.length,
    employed: sources.residents.filter((r) => r.occupationId && !NON_WORKING.has(r.occupationId)).length,
    activityCounts: counts,
    workingResidents: working,
    restingResidents: resting,
    pendingTravelResidents: pending,
    businessStats: buildBusinessSnapshots(sources),
    crowd: sources.crowd ? sources.crowd() : undefined,
    gatherings: sources.gatherings
      ? sources.gatherings().map((spot) => ({
          ...spot,
          label: locationLabel(sources.locations, spot.locationId),
        }))
      : undefined,
    lifeEvents: sources.lifeEvents ? sources.lifeEvents() : undefined,
    selectedResident: selectedResidentId ? buildResidentSnapshot(sources, selectedResidentId) : undefined,
  };
}

const NON_WORKING = new Set(["child", "elder", "homemaker", "unemployed"]);
