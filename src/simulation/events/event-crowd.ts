import { entryAt, type DailySchedule } from "../schedules/schedule-types";
import type { ActivityType } from "../schedules/activity-types";
import type { Resident } from "../residents/resident-types";
import type { WeatherSnapshot } from "../weather/weather-types";
import { weatherEffects } from "../weather/weather-effects";
import { wrapMinute } from "../resident-travel/travel-types";
import type { CityEvent } from "./event-types";
import {
  mayJoinFestival,
  planParticipation,
  type EventParticipant,
  type EventRole,
  type ParticipationPlan,
} from "./event-participation";
import { festivalActivityFor, type FestivalActivityKind, type FestivalActivitySpec } from "./festival-activity";
import { planHouseholdVisits, type HouseholdVisitCandidate, type HouseholdVisitPlan } from "./festival-visits";
import { seededInt } from "../../core/random";

/** One place inside a venue a household can stand at. */
export interface EventSpot {
  locationId: string;
  nodeId: string;
  position: { x: number; z: number };
}

export interface EventCrowdOptions {
  seed: string;
  /** The same source the engine ticks, so rosters follow the real status. */
  events: { all(): readonly CityEvent[] };
  residents: readonly Resident[];
  schedules: ReadonlyMap<string, DailySchedule>;
  /** Where the crowd may stand for an event: a street node, a dock, a gate. */
  spotsFor: (event: CityEvent) => readonly EventSpot[];
  /** Residents who already owe the event a role (host, staff, stall vendor). */
  dutyFor?: (event: CityEvent) => ReadonlyMap<string, EventRole>;
  /** Home gate position for a building, used only to weigh the walk. */
  homeOf: (buildingId: string) => { x: number; z: number } | null;
  /** A walkable home gate, used as a New Year visit destination. */
  homeSpotOf?: (buildingId: string) => EventSpot | null;
  /** Festival-specific behaviour; defaults to the built-in four-festival map. */
  activityFor?: (event: CityEvent) => FestivalActivitySpec | null;
  weather?: () => WeatherSnapshot | null;
  maxParticipants?: number;
  /**
   * Called once per arrival, with the minute it happened. Used to let a visitor
   * buy something at the stalls; the crowd still does not move anyone itself.
   */
  onArrived?: (residentId: string, eventId: string, atMinute: number) => void;
  /**
   * Someone the city already has errands booked for — an open shopping trip, for
   * instance. Free time on the schedule is not the same as free hands.
   */
  busy?: (residentId: string) => boolean;
}

export interface EventInvitation {
  eventId: string;
  role: EventRole;
  locationId: string;
  nodeId: string;
  endsAtMinute: number;
  /** The schedule activity the walker records while going to the event. */
  activity: ActivityType;
  festivalActivity?: FestivalActivityKind;
  /** Set on a New Year call: whose gate this household is visiting. */
  hostHouseholdId?: string;
}

export interface EventCrowdStats {
  events: number;
  /** Everyone considered for a roster, before sleep/job/distance filters. */
  candidates: number;
  /** How many of them were free or held a duty. */
  available: number;
  /** Late-night reunion candidates woken by a deterministic ticket. */
  woken: number;
  arrived: number;
  left: number;
  refused: number;
  byRole: Partial<Record<EventRole, number>>;
  byActivity: Partial<Record<FestivalActivityKind, number>>;
  /** Households that stayed home to receive New Year calls. */
  hosts: number;
  /** Arrivals that landed at a host's gate rather than the venue. */
  visits: number;
}

interface Roster {
  event: CityEvent;
  plan: ParticipationPlan;
  spots: readonly EventSpot[];
  venueSpotCount: number;
  activity: FestivalActivitySpec | null;
  visit: HouseholdVisitPlan | null;
  byResident: Map<string, EventParticipant>;
}

const INVITE_STATUSES = new Set(["active", "peak"]);
/** How long before the end we stop letting people walk in. */
const JOIN_MARGIN_MINUTES = 4;
/** A resident who cannot plan a way home gives up after this many tries. */
const DEPARTURE_ATTEMPTS = 3;

/**
 * Runs the crowd side of an event: who is invited, when their household leaves,
 * which gate they walk to, and how they get home when it closes.
 *
 * It answers questions and keeps bookkeeping; it never moves anyone. The
 * pedestrian system asks for an invitation while planning a trip and reports the
 * arrival back, so the same walk network and the same walkers are used as any
 * ordinary errand. Nothing here reads Three.js, React or the DOM.
 */
export class EventCrowd {
  private readonly seed: string;
  private readonly events: EventCrowdOptions["events"];
  private readonly residents: readonly Resident[];
  private readonly schedules: ReadonlyMap<string, DailySchedule>;
  private readonly spotsFor: EventCrowdOptions["spotsFor"];
  private readonly dutyFor: EventCrowdOptions["dutyFor"];
  private readonly homeOf: EventCrowdOptions["homeOf"];
  private readonly homeSpotOf: EventCrowdOptions["homeSpotOf"];
  private readonly activityFor: EventCrowdOptions["activityFor"];
  private readonly weather: EventCrowdOptions["weather"];
  private readonly maxParticipants: number | undefined;
  private readonly onArrived: EventCrowdOptions["onArrived"];
  private readonly busy: EventCrowdOptions["busy"];
  private readonly rosters = new Map<string, Roster>();
  /** Residents currently standing at an event. */
  private readonly visiting = new Map<string, string>();
  /** Residents walking home from an event that is over. */
  private readonly departing = new Map<string, { eventId: string; attempts: number }>();
  /** Residents who already went home, so a closing event cannot pull them back. */
  private readonly finished = new Set<string>();
  private readonly counters: EventCrowdStats = { events: 0, candidates: 0, available: 0, woken: 0, arrived: 0, left: 0, refused: 0, byRole: {}, byActivity: {}, hosts: 0, visits: 0 };

  constructor(options: EventCrowdOptions) {
    this.seed = options.seed;
    this.events = options.events;
    this.residents = options.residents;
    this.schedules = options.schedules;
    this.spotsFor = options.spotsFor;
    this.dutyFor = options.dutyFor;
    this.homeOf = options.homeOf;
    this.homeSpotOf = options.homeSpotOf;
    this.activityFor = options.activityFor;
    this.weather = options.weather;
    this.maxParticipants = options.maxParticipants;
    this.onArrived = options.onArrived;
    this.busy = options.busy;
  }

  /** Attendance built for one event so far; exposed for the UI and tests. */
  planFor(eventId: string): ParticipationPlan | undefined {
    return this.rosters.get(eventId)?.plan;
  }

  stats(): EventCrowdStats {
    return { ...this.counters, byRole: { ...this.counters.byRole }, byActivity: { ...this.counters.byActivity } };
  }

  /** New Year household pairings for one event, once its roster exists. */
  visitFor(eventId: string): HouseholdVisitPlan | undefined {
    return this.rosters.get(eventId)?.visit ?? undefined;
  }

  /** The activity a festival assigns to walkers, for panels and tests. */
  activityForEvent(event: CityEvent): FestivalActivitySpec | null {
    return this.activityFor?.(event) ?? festivalActivityFor(event.definitionId);
  }

  attendingCount(): number {
    return this.visiting.size;
  }

  /** What an attending resident is doing, for the pedestrian pose. */
  festivalActivityFor(residentId: string): FestivalActivityKind | undefined {
    const eventId = this.visiting.get(residentId);
    if (!eventId) return undefined;
    return this.rosters.get(eventId)?.activity?.kind;
  }

  /** How many walkers are standing at each event right now, keyed by event id. */
  attendingByEvent(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const eventId of this.visiting.values()) {
      counts.set(eventId, (counts.get(eventId) ?? 0) + 1);
    }
    return counts;
  }

  /**
   * The next household trip this resident owes an event, or null. A resident is
   * only invited once their group's wave has come and only while the event is
   * actually open.
   */
  invitationFor(residentId: string, atMinute: number): EventInvitation | null {
    if (this.visiting.has(residentId) || this.departing.has(residentId)) return null;
    for (const event of this.events.all()) {
      if (!INVITE_STATUSES.has(event.status)) continue;
      if (atMinute < event.scheduledStart) continue;
      if (atMinute > event.scheduledEnd - JOIN_MARGIN_MINUTES) continue;
      if (this.finished.has(`${event.id}:${residentId}`)) continue;
      const roster = this.rosterFor(event);
      if (!roster) continue;
      const participant = roster.byResident.get(residentId);
      if (!participant) continue;
      if (atMinute < event.scheduledStart + participant.arrivalOffsetMinutes) continue;
      const spot = roster.spots[participant.spotIndex % roster.spots.length];
      if (!spot) {
        this.counters.refused += 1;
        continue;
      }
      const assignment = roster.visit?.assignments.find((entry) => entry.guestHouseholdId === participant.householdId);
      return {
        eventId: event.id,
        role: participant.role,
        locationId: spot.locationId,
        nodeId: spot.nodeId,
        endsAtMinute: event.scheduledEnd,
        activity: roster.activity?.activity ?? "entertainment",
        ...(roster.activity ? { festivalActivity: roster.activity.kind } : {}),
        ...(assignment ? { hostHouseholdId: assignment.hostHouseholdId } : {}),
      };
    }
    return null;
  }

  /** Called when the walker has actually arrived at the event. */
  noteArrived(residentId: string, eventId: string, atMinute = 0): void {
    this.departing.delete(residentId);
    const previous = this.visiting.get(residentId);
    this.visiting.set(residentId, eventId);
    if (previous === eventId) return;
    const roster = this.rosters.get(eventId);
    const participant = roster?.plan.participants.find((entry) => entry.residentId === residentId);
    const role = participant?.role ?? "participant";
    this.counters.arrived += 1;
    this.counters.byRole[role] = (this.counters.byRole[role] ?? 0) + 1;
    const activity = roster?.activity?.kind;
    if (activity) this.counters.byActivity[activity] = (this.counters.byActivity[activity] ?? 0) + 1;
    if (roster?.visit && participant && roster.visit.assignments.some((entry) => entry.guestHouseholdId === participant.householdId)) {
      this.counters.visits += 1;
    }
    this.onArrived?.(residentId, eventId, atMinute);
  }

  /**
   * True when this resident attended an event that is now closing, so the caller
   * should walk them home before the next schedule block.
   */
  departureFor(residentId: string, atMinute: number): { eventId: string } | null {
    const eventId = this.visiting.get(residentId);
    if (eventId) {
      const event = this.eventById(eventId);
      const over = !event || !INVITE_STATUSES.has(event.status) || atMinute >= event.scheduledEnd - JOIN_MARGIN_MINUTES;
      if (!over) return null;
      this.visiting.delete(residentId);
      this.departing.set(residentId, { eventId, attempts: 0 });
      return { eventId };
    }
    const pending = this.departing.get(residentId);
    return pending ? { eventId: pending.eventId } : null;
  }

  /** The walk home landed: stop asking, and count the departure once. */
  noteReturned(residentId: string): void {
    const pending = this.departing.get(residentId);
    if (!pending) return;
    this.departing.delete(residentId);
    this.finished.add(`${pending.eventId}:${residentId}`);
    this.counters.left += 1;
  }

  /** No route home this time; after a few tries let the resident stand. */
  noteReturnFailed(residentId: string): void {
    const pending = this.departing.get(residentId);
    if (!pending) return;
    pending.attempts += 1;
    if (pending.attempts < DEPARTURE_ATTEMPTS) return;
    this.departing.delete(residentId);
    this.finished.add(`${pending.eventId}:${residentId}`);
    this.counters.left += 1;
  }

  private eventById(eventId: string): CityEvent | undefined {
    return this.events.all().find((event) => event.id === eventId);
  }

  private rosterFor(event: CityEvent): Roster | null {
    const cached = this.rosters.get(event.id);
    if (cached) return cached;
    const spots = this.spotsFor(event);
    if (spots.length === 0) {
      this.counters.refused += 1;
      return null;
    }
    const duties = this.dutyFor?.(event) ?? new Map<string, EventRole>();
    const festivalActivity = this.activityForEvent(event);
    const minuteOfDay = wrapMinute(event.scheduledStart);
    const candidates = [];
    const woken = new Set<string>();
    const householdCandidates = new Map<string, { householdId: string; available: boolean; hasAdult: boolean; duty: boolean; spot: EventSpot | null }>();
    for (const resident of this.residents) {
      const home = this.homePosition(resident);
      if (!home) continue;
      const schedule = this.schedules.get(resident.id);
      const activity = schedule ? entryAt(schedule, minuteOfDay).activity : "idle";
      const dutyRole = duties.get(resident.id);
      // New Year calls start at dawn, before the ordinary sleep block ends.
      // Dawn calls can wake a sleeping household. At 23:30 the reunion only
      // wakes adults who draw a low deterministic ticket, never the whole town.
      const reunionWake =
        festivalActivity?.kind === "family-reunion" &&
        activity === "sleeping" &&
        resident.lifeStage !== "child" &&
        seededInt(`${this.seed}:${resident.id}:reunion`, 0, 100) < 38;
      const festiveWake = activity === "sleeping" && (festivalActivity?.kind === "new-year-visit" || reunionWake);
      if (festiveWake) woken.add(resident.id);
      const free = dutyRole === undefined && (mayJoinFestival(activity) || festiveWake) && !this.busy?.(resident.id);
      candidates.push({
        residentId: resident.id,
        householdId: resident.householdId,
        lifeStage: resident.lifeStage,
        home,
        available: dutyRole !== undefined || free,
        dutyRole,
      });
      const household = householdCandidates.get(resident.householdId) ?? {
        householdId: resident.householdId,
        available: false,
        hasAdult: false,
        duty: false,
        spot: null,
      };
      household.available = household.available || free;
      household.hasAdult = household.hasAdult || resident.lifeStage !== "child";
      household.duty = household.duty || dutyRole !== undefined;
      household.spot = household.spot ?? this.homeSpotOf?.(resident.homeBuildingId) ?? null;
      householdCandidates.set(resident.householdId, household);
    }
    const appeal = weatherEffects(this.weather?.() ?? null).outdoorAppeal;
    this.counters.candidates += candidates.length;
    this.counters.available += candidates.filter((candidate) => candidate.available).length;
    this.counters.woken += woken.size;
    const plan = planParticipation(
      {
        seed: this.seed,
        eventId: event.id,
        category: event.category,
        venue: spots[0].position,
        capacity: event.capacity,
        spots: spots.length,
        durationMinutes: Math.max(0, event.scheduledEnd - event.scheduledStart),
        appeal,
        maxParticipants: this.maxParticipants,
      },
      candidates,
    );
    let visit: HouseholdVisitPlan | null = null;
    if (festivalActivity?.householdVisits) {
      const guestHouseholds = plan.groups
        .filter((group) => group.residentIds.every((residentId) => !duties.has(residentId)))
        .map((group) => group.groupId);
      const households: HouseholdVisitCandidate[] = [...householdCandidates.values()].flatMap((household) =>
        household.spot
          ? [{
              householdId: household.householdId,
              spot: household.spot,
              available: household.available,
              hasAdult: household.hasAdult,
              duty: household.duty,
            }]
          : [],
      );
      visit = planHouseholdVisits({
        seed: this.seed,
        eventId: event.id,
        venueSpotCount: spots.length,
        guestHouseholds,
        households,
      });
      if (visit) {
        const assignmentByHousehold = new Map(visit.assignments.map((entry) => [entry.guestHouseholdId, entry]));
        for (const participant of plan.participants) {
          const assignment = assignmentByHousehold.get(participant.householdId);
          if (assignment) participant.spotIndex = assignment.spotIndex;
        }
        this.counters.hosts += visit.hostHouseholds.length;
      }
    }
    if (festivalActivity) {
      for (const participant of plan.participants) {
        if (duties.has(participant.residentId)) continue;
        if (participant.role === "participant" || participant.role === "resident") participant.role = festivalActivity.role;
      }
    }
    const rosterSpots = visit ? [...spots, ...visit.hostSpots] : spots;
    const roster: Roster = {
      event,
      plan,
      spots: rosterSpots,
      venueSpotCount: spots.length,
      activity: festivalActivity,
      visit,
      byResident: new Map(plan.participants.map((participant) => [participant.residentId, participant])),
    };
    this.rosters.set(event.id, roster);
    this.counters.events += 1;
    return roster;
  }

  private homePosition(resident: Resident): { x: number; z: number } | null {
    return this.homeOf(resident.homeBuildingId);
  }
}