import type { TownWorld } from "../../world/types";
import type { NavigationAssets, WalkNode } from "../../world/navigation/navigation-types";
import { buildWalkGraph, type WalkGraph } from "../../world/navigation/walk-network";
import { createPathQuery, type PathQuery } from "../navigation/path-query";
import { buildLocationIndex, type NavigationLocationIndex } from "../navigation/location-index";
import type { BuildingEntrance } from "../../world/navigation/navigation-types";
import { LifeEventLog, type LifeEvent } from "../life/life-event-log";
import type { SimulationContext } from "../simulation-context";
import { entryAt, nextEntry, type ScheduleEntry } from "../schedules/schedule-types";
import type { ActivityType } from "../schedules/activity-types";
import type { Business, Workplace } from "../occupations/business-types";
import type { Resident } from "../residents/resident-types";
import type { PathCacheStats } from "../navigation/pathfinding-types";
import { DepartureScheduler } from "../resident-travel/departure-scheduler";
import { planTravel } from "../resident-travel/travel-planner";
import { minutesUntil, wrapMinute } from "../resident-travel/travel-types";
import { blockAgent, dispatchPlan } from "../resident-travel/navigation-dispatcher";
import { ActivityDirector, type ActivityGoal, type ActivitySummary } from "../activities/activity-director";
import { SocialDirector, type SocialCandidate } from "../social/social-director";
import type { SocialInteraction, SocialSummary } from "../social/social-types";
import { VenueOccupancy } from "../activities/venue-occupancy";
import { waitsOutWeather, weatherEffects } from "../weather/weather-effects";
import type { EventCrowd, EventInvitation } from "../events/event-crowd";
import type { WeatherState } from "../weather/weather-types";
import { buildCrowdStats, countMovement, type CrowdStats } from "./crowd-stats";
import { buildVenueIndex } from "../venues/venue-capacity";
import { seededInt } from "../../core/random";
import { PedestrianAgent } from "./pedestrian-agent";
import {
  DEFAULT_PEDESTRIAN_MOTION,
  effectiveWalkSpeed,
  speedBreakdown,
  type PedestrianMotionConfig,
} from "./pedestrian-motion";
import { PedestrianSpatialGrid } from "./pedestrian-spatial-grid";
import { resolveAvoidance } from "./pedestrian-avoidance";
import { turnToward } from "./pedestrian-orientation";
import { crowdSpeedFactor } from "./pedestrian-crowd-control";
import {
  bandFor,
  intervalFor,
  DEFAULT_MOBILITY_BANDS,
  DEFAULT_SIMULATION_UPDATE,
  type MobilityBand,
  type MobilityBandConfig,
  type SimulationUpdateConfig,
} from "./update-config";
import {
  emptyPedestrianSummary,
  WALK_SPEEDS,
  type CharacterPreset,
  type PedestrianDoorMetrics,
  type PedestrianDoorRequest,
  type PedestrianMotionView,
  type PedestrianSource,
  type PedestrianSummary,
  type PedestrianTransform,
  type ResidentNavigationRuntime,
  type ResidentNavigationView,
} from "./pedestrian-types";

export interface TripRequest {
  residentId: string;
  targetLocationId: string;
  activity: ActivityType;
  targetMinuteOfDay: number;
  nowMinuteOfDay: number;
  atMinute: number;
}

export interface TripRequestResult {
  ok: boolean;
  reason?: string;
  travelSeconds?: number;
}

export interface PedestrianSystemOptions {
  context: SimulationContext;
  assets: NavigationAssets;
  graph?: WalkGraph;
  locations?: NavigationLocationIndex;
  query?: PathQuery;
  /** Per-band refresh cadence; the defaults keep the watched street at full detail. */
  update?: Partial<SimulationUpdateConfig>;
  bands?: Partial<MobilityBandConfig>;
  /** Town-wide walking correction; defaults to half speed. */
  motion?: Partial<PedestrianMotionConfig>;
  /** Browser bridge to the renderer; tests leave it undefined. */
  doorSink?: (request: PedestrianDoorRequest) => void;
}

const MAX_SUBSTEPS = 12;
const ADVANCE_CHUNK_MINUTES = 1;
const BLOCK_RETRY_MINUTES = 6;
/** A trip is only planned once its target minute is this close; idle residents stay idle. */
const PLAN_LOOKAHEAD_MINUTES = 90;
const STRIDE_PHASE_PER_METRE = 2.1;
/** A walker opens the destination door only once this close to its entrance. */
const DOOR_APPROACH_METRES = 3.0;
const VENUE_ARCHETYPES = new Set(["restaurant", "teahouse", "school", "temple", "courtyard-mansion", "pharmacy", "inn"]);

/**
 * Owns every walker: plans trips from the schedule, walks them along the walk
 * network and reports transforms for the renderer. It never touches Three.js and
 * never rewrites a schedule.
 */
export class PedestrianSystem implements PedestrianSource {
  private readonly context: SimulationContext;
  private readonly town: TownWorld;
  private readonly assets: NavigationAssets;
  private readonly graph: WalkGraph;
  private readonly locations: NavigationLocationIndex;
  private readonly query: PathQuery;
  private readonly scheduler = new DepartureScheduler();
  private readonly director: ActivityDirector;
  private readonly plannedGoals = new Map<string, ActivityGoal>();
  /** Resident → event they are walking to or standing at. */
  private readonly eventVisits = new Map<string, string>();
  /** Festival activity while walking to a venue; the crowd supplies it after arrival. */
  private readonly eventFestivals = new Map<string, NonNullable<EventInvitation["festivalActivity"]>>();
  /** Residents walking home from a festival that has closed. */
  private readonly eventReturns = new Set<string>();
  private crowd: EventCrowd | null = null;
  private readonly planDeferUntil = new Map<string, number>();
  private readonly social: SocialDirector;
  private readonly workplaceLocation = new Map<string, string>();
  private lastSocialMinute = Number.NEGATIVE_INFINITY;
  private readonly grid = new PedestrianSpatialGrid(8);
  private readonly agents = new Map<string, PedestrianAgent>();
  private readonly blockedUntil = new Map<string, number>();
  private lastPlanMinute = Number.NEGATIVE_INFINITY;
  private readonly update: SimulationUpdateConfig;
  private readonly bands: MobilityBandConfig;
  private readonly motion: PedestrianMotionConfig;
  /** A weather change invalidates every ETA; recomputed once at the next advance. */
  private weatherEtaDirty = false;
  private focus: { x: number; z: number } = { x: 0, z: 0 };
  private readonly bandStats: Record<MobilityBand, number> = { near: 0, mid: 0, far: 0 };
  private detailedSteps = 0;
  private readonly planStats = { considered: 0, sameLocation: 0, tooEarly: 0, capacityDenied: 0, weatherSkipped: 0, eventTrips: 0, missingFrom: 0, missingTo: 0, pathFailed: 0, planned: 0, departed: 0 };
  /** Weather the walkers are currently moving through; null until the engine sets it. */
  private weather: WeatherState | null = null;
  private weatherSpeedFactor = 1;
  private readonly motionStats = { maxMetres: 0, maxMetresResident: "", maxStepMinutes: 0, maxAdvanceMinutes: 0 };
  /** Integer minute the transform activities were last refreshed at. */
  private activityMinute = Number.NEGATIVE_INFINITY;
  private readonly dispatchLog: { residentId: string; atMinute: number; from: string; to: string; target: number; departure: number; travelSeconds: number; late: boolean }[] = [];
  private lastAtMinute = 0;
  /** Door-bearing entrances by building, used only to place NPC door requests. */
  private readonly entranceByBuilding = new Map<string, BuildingEntrance>();
  private readonly doorSink?: (request: PedestrianDoorRequest) => void;
  private readonly life = new LifeEventLog();
  /** Resident → pathId whose arrival door has already been requested. */
  private readonly openedDoorTrips = new Map<string, string>();
  private doorRequestCount = 0;
  private doorSuppressed = 0;
  private readonly doorBuildings = new Set<string>();
  private lastDoorRequest: PedestrianDoorRequest | null = null;

  constructor(options: PedestrianSystemOptions) {
    this.context = options.context;
    this.town = options.context.town;
    this.assets = options.assets;
    this.graph = options.graph ?? buildWalkGraph(options.assets.network);
    this.locations = options.locations ?? buildLocationIndex(this.town, options.assets);
    this.query = options.query ?? createPathQuery(this.graph);
    this.update = { ...DEFAULT_SIMULATION_UPDATE, ...options.update };
    this.bands = { ...DEFAULT_MOBILITY_BANDS, ...options.bands };
    this.motion = { ...DEFAULT_PEDESTRIAN_MOTION, ...options.motion };
    this.doorSink = options.doorSink;
    for (const entrance of options.assets.entrances) {
      if (!this.entranceByBuilding.has(entrance.buildingId)) this.entranceByBuilding.set(entrance.buildingId, entrance);
    }
    const venues = buildVenueIndex(this.town, this.context.world.workplaces);
    const occupancy = new VenueOccupancy(new Map([...venues].map(([buildingId, venue]) => [buildingId, venue.guests])));
    this.director = new ActivityDirector({
      seed: this.town.config.seed,
      locations: this.context.locations,
      schedulesByResidentId: this.context.schedulesByResidentId,
      residentsById: this.context.residentsById,
      workplaceLocations: new Map(this.context.world.workplaces.map((workplace) => [workplace.id, workplace.locationId])),
      occupancy,
    });
    this.social = new SocialDirector({
      seed: this.town.config.seed,
      spaces: {
        teahouses: this.context.locations.teahouses,
        restaurants: this.context.locations.restaurants,
        temples: this.context.locations.temples,
        marketRoads: this.context.locations.marketRoads,
        parks: this.context.locations.parks,
      },
    });
    for (const workplace of this.context.world.workplaces) {
      this.workplaceLocation.set(workplace.id, workplace.locationId);
    }
    this.seedAgents();
  }

  get graphRef(): WalkGraph {
    return this.graph;
  }

  get locationIndex(): NavigationLocationIndex {
    return this.locations;
  }

  advance(simMinutes: number, atMinute: number): void {
    if (!Number.isFinite(simMinutes) || simMinutes <= 0) return;
    this.lastAtMinute = Math.max(atMinute, this.lastAtMinute);
    this.motionStats.maxAdvanceMinutes = Math.max(this.motionStats.maxAdvanceMinutes, simMinutes);
    // A big fast-forward is replayed as a run of one-minute steps, so walking
    // 180 minutes at once lands where 180 single minutes land. One unbroken
    // step would cap motion at MAX_SUBSTEPS and never re-plan on the way.
    let cursor = atMinute - simMinutes;
    let remaining = simMinutes;
    while (remaining > 1e-9) {
      const chunk = Math.min(ADVANCE_CHUNK_MINUTES, remaining);
      cursor += chunk;
      const minuteOfDay = wrapMinute(cursor);
      if (cursor - this.lastPlanMinute >= this.update.scheduleUpdateInterval - 1e-9) {
        this.planTrips(minuteOfDay, cursor);
        this.lastPlanMinute = cursor;
      }
      this.stepAgents(chunk, cursor);
      this.stepSocial(cursor, minuteOfDay);
      this.refreshActivities(minuteOfDay);
      remaining -= chunk;
    }
    if (this.weatherEtaDirty) {
      this.weatherEtaDirty = false;
      this.refreshArrivalEstimates();
    }
  }

  /**
   * Publish the current schedule block on every transform so the renderer can
   * pick a pose without touching resident or schedule data itself. Refreshed at
   * most once per simulated minute; activities only change on block boundaries.
   */
  private refreshActivities(minuteOfDay: number): void {
    const whole = Math.floor(minuteOfDay);
    if (whole === this.activityMinute) return;
    this.activityMinute = whole;
    for (const agent of this.agents.values()) {
      const schedule = this.context.schedulesByResidentId.get(agent.residentId);
      if (!schedule) continue;
      // Someone at a festival is watching the festival, not following the block
      // that sent them there — otherwise a lantern crowd would all sit down to eat.
      const festivalActivity =
        this.eventFestivals.get(agent.residentId) ?? this.crowd?.festivalActivityFor(agent.residentId);
      agent.transform.festivalActivity = festivalActivity;
      agent.transform.activity = this.eventVisits.has(agent.residentId) || festivalActivity
        ? "entertainment"
        : entryAt(schedule, minuteOfDay).activity;
    }
  }

  transforms(): PedestrianTransform[] {
    return [...this.agents.values()]
      .sort((a, b) => a.residentId.localeCompare(b.residentId))
      .map((agent) => agent.transform);
  }

  transform(residentId: string): PedestrianTransform | undefined {
    return this.agents.get(residentId)?.transform;
  }

  navigationRuntime(residentId: string): ResidentNavigationRuntime | undefined {
    return this.agents.get(residentId)?.runtime;
  }

  pathFor(residentId: string) {
    return this.agents.get(residentId)?.path ?? undefined;
  }

  navigationView(residentId: string): ResidentNavigationView | undefined {
    const agent = this.agents.get(residentId);
    if (!agent || !agent.path || !agent.runtime.destinationLocationId) return undefined;
    const total = agent.runtime.totalDistance;
    const travelled = Math.min(agent.runtime.travelledDistance, total);
    return {
      residentId,
      path: agent.path,
      runtime: { ...agent.runtime },
      progress: total <= 0 ? 1 : travelled / total,
      remainingDistance: Math.max(0, total - travelled),
      estimatedArrivalMinute: agent.runtime.estimatedArrivalAt,
      currentPoint: { ...agent.transform.position },
      heading: agent.transform.rotation,
      motion: this.motionView(residentId),
    };
  }

  /**
   * The resident panel's speed arithmetic. A walker who is standing reports no
   * crowd penalty: the stall factor belongs to a walk in progress, not to the
   * person's legs, and showing it while parked would misread the next trip.
   */
  motionView(residentId: string): PedestrianMotionView | undefined {
    const agent = this.agents.get(residentId);
    if (!agent) return undefined;
    const crowdFactor = agent.transform.walking ? agent.pace : 1;
    const breakdown = speedBreakdown(agent.baseSpeed, this.motion, crowdFactor, this.weatherSpeedFactor);
    return { residentId, ...breakdown, walking: agent.transform.walking };
  }

  /**
   * The speed a route is planned at: the town-wide correction plus the weather
   * that will hold for the walk. Crowd pace is deliberately absent — it is only
   * known once the walker is on the street, and counting it here as well would
   * shorten the walk twice for the same queue.
   */
  private planningSpeed(agent: PedestrianAgent): number {
    return effectiveWalkSpeed(agent.baseSpeed, this.motion, 1, this.weatherSpeedFactor);
  }

  /** Re-estimate every walk in progress after a weather change. */
  private refreshArrivalEstimates(): void {
    for (const agent of this.agents.values()) {
      if (agent.runtime.navigationState !== "moving" || !agent.path) continue;
      const remaining = Math.max(0, agent.path.totalDistance - agent.travelled);
      const speed = effectiveWalkSpeed(agent.baseSpeed, this.motion, agent.pace, this.weatherSpeedFactor);
      agent.runtime.estimatedArrivalAt = speed > 0 ? this.lastAtMinute + remaining / speed / 60 : undefined;
    }
  }

  summary(): PedestrianSummary {
    const summary = emptyPedestrianSummary();
    for (const agent of this.agents.values()) {
      summary.total += 1;
      switch (agent.runtime.navigationState) {
        case "moving":
          summary.moving += 1;
          break;
        case "requested":
        case "planning":
          summary.waiting += 1;
          break;
        case "blocked":
          summary.blocked += 1;
          break;
        case "arrived":
          summary.arrived += 1;
          break;
        default:
          summary.standing += 1;
          break;
      }
    }
    return summary;
  }

  stats(): PathCacheStats {
    return this.query.getStats();
  }

  /**
   * Sends one resident to a location on behalf of another system (a shop trip,
   * a delivery). The schedule is untouched: the trip simply occupies the walker
   * until it arrives, then normal schedule planning resumes.
   */
  requestTrip(request: TripRequest): TripRequestResult {
    const agent = this.agents.get(request.residentId);
    if (!agent) return { ok: false, reason: "unknown-resident" };
    const state = agent.runtime.navigationState;
    if (state === "moving" || state === "requested" || state === "planning") {
      return { ok: false, reason: "busy" };
    }
    const resident = this.context.residentsById.get(request.residentId);
    const fromLocationId =
      agent.runtime.currentLocationId ?? resident?.homeBuildingId ?? null;
    if (!fromLocationId) return { ok: false, reason: "no-location" };
    if (fromLocationId === request.targetLocationId) {
      return { ok: false, reason: "already-there" };
    }
    const fromNodeId = this.locations.nodeIdFor(fromLocationId);
    const toNodeId = this.locations.nodeIdFor(request.targetLocationId);
    if (!fromNodeId || !toNodeId) return { ok: false, reason: "no walk access" };

    const planned = planTravel(
      {
        residentId: request.residentId,
        fromLocationId,
        toLocationId: request.targetLocationId,
        fromNodeId,
        toNodeId,
        activity: request.activity,
        targetMinuteOfDay: request.targetMinuteOfDay,
        nowMinuteOfDay: request.nowMinuteOfDay,
        speed: this.planningSpeed(agent),
      },
      this.query,
    );
    if (!planned.ok) {
      blockAgent(agent, planned.reason, request.atMinute);
      return { ok: false, reason: planned.reason };
    }
    this.scheduler.schedule(planned.plan);
    agent.runtime.navigationState = "requested";
    agent.runtime.destinationLocationId = planned.plan.toLocationId;
    this.blockedUntil.delete(request.residentId);
    this.endSocial(request.residentId, request.atMinute);
    return { ok: true, travelSeconds: planned.plan.travelSeconds };
  }

  /** Real walking metres between two locations; null when either has no walk access. */
  walkCostBetween(fromLocationId: string, toLocationId: string): number | null {
    const fromNodeId = this.locations.nodeIdFor(fromLocationId);
    const toNodeId = this.locations.nodeIdFor(toLocationId);
    if (!fromNodeId || !toNodeId) return null;
    const result = this.query.find(fromNodeId, toNodeId);
    return result.ok ? result.totalDistance : null;
  }

  /** Debug: every node the residents may stand on. */
  walkNodes(): WalkNode[] {
    return this.graph.network.nodes;
  }

  agentIds(): string[] {
    return [...this.agents.keys()].sort();
  }

  private seedAgents(): void {
    for (const resident of this.context.world.residents) {
      const homeNode = this.homeNodeFor(resident);
      const preset = presetFor(
        resident,
        resident.workplaceId ? this.context.workplacesById.get(resident.workplaceId) : undefined,
        this.businessFor(resident),
      );
      const baseSpeed = WALK_SPEEDS[preset];
      const point = homeNode?.position ?? { x: 0, y: 0, z: 0 };
      const agent = new PedestrianAgent(resident.id, preset, baseSpeed, this.motion, resident.homeBuildingId, point);
      if (homeNode) agent.transform.rotation = 0;
      this.agents.set(resident.id, agent);
    }
  }

  private homeNodeFor(resident: Resident): WalkNode | null {
    const entrance = this.assets.entrances.find((entry) => entry.buildingId === resident.homeBuildingId);
    if (!entrance) return null;
    return this.graph.nodeById.get(entrance.connectedWalkNodeId) ?? null;
  }

  private businessFor(resident: Resident): Business | undefined {
    const workplace = resident.workplaceId ? this.context.workplacesById.get(resident.workplaceId) : undefined;
    if (!workplace?.buildingId) return undefined;
    return this.context.businessByBuildingId.get(workplace.buildingId);
  }


  /**
   * Event traffic, in both directions. A resident whose household wave has come
   * walks to the event no matter what the next schedule block says; a resident
   * standing at an event that has closed walks home first. Returns true when the
   * trip was handled here so the schedule logic does not plan a second one.
   */
  private eventTrip(agent: PedestrianAgent, resident: Resident, current: ScheduleEntry, minuteOfDay: number, atMinute: number): boolean {
    const crowd = this.crowd;
    if (!crowd) return false;

    const departure = crowd.departureFor(resident.id, atMinute);
    if (departure) {
      const homeLocationId = current.locationId;
      const fromLocationId = agent.runtime.currentLocationId ?? homeLocationId;
      if (fromLocationId === homeLocationId) {
        crowd.noteReturned(resident.id);
        return false;
      }
      const fromNodeId = this.locations.nodeIdFor(fromLocationId) ?? this.locations.nodeIdFor(resident.homeBuildingId);
      const toNodeId = this.locations.nodeIdFor(homeLocationId);
      if (!fromNodeId || !toNodeId) {
        crowd.noteReturnFailed(resident.id);
        return false;
      }
      const planned = planTravel(
        {
          residentId: resident.id,
          fromLocationId,
          toLocationId: homeLocationId,
          fromNodeId,
          toNodeId,
          activity: current.activity,
          targetMinuteOfDay: minuteOfDay,
          nowMinuteOfDay: minuteOfDay,
          speed: this.planningSpeed(agent),
        },
        this.query,
      );
      if (!planned.ok) {
        this.planStats.pathFailed += 1;
        crowd.noteReturnFailed(resident.id);
        blockAgent(agent, planned.reason, atMinute);
        this.blockedUntil.set(resident.id, atMinute + BLOCK_RETRY_MINUTES);
        return true;
      }
      this.eventReturns.add(resident.id);
      this.planStats.eventTrips += 1;
      this.scheduler.schedule(planned.plan);
      agent.runtime.navigationState = "requested";
      agent.runtime.destinationLocationId = planned.plan.toLocationId;
      return true;
    }

    const invitation = crowd.invitationFor(resident.id, atMinute);
    if (!invitation) return false;
    const fromLocationId = agent.runtime.currentLocationId ?? current.locationId;
    if (fromLocationId === invitation.locationId) return false;
    const fromNodeId = this.locations.nodeIdFor(fromLocationId) ?? this.locations.nodeIdFor(resident.homeBuildingId);
    if (!fromNodeId) {
      this.planStats.missingFrom += 1;
      return true;
    }
    const planned = planTravel(
      {
        residentId: resident.id,
        fromLocationId,
        toLocationId: invitation.locationId,
        fromNodeId,
        toNodeId: invitation.nodeId,
        activity: invitation.activity,
        targetMinuteOfDay: minuteOfDay,
        nowMinuteOfDay: minuteOfDay,
        speed: this.planningSpeed(agent),
      },
      this.query,
    );
    if (!planned.ok) {
      this.planStats.pathFailed += 1;
      blockAgent(agent, planned.reason, atMinute);
      this.blockedUntil.set(resident.id, atMinute + BLOCK_RETRY_MINUTES);
      return true;
    }
    this.eventVisits.set(resident.id, invitation.eventId);
    if (invitation.festivalActivity) this.eventFestivals.set(resident.id, invitation.festivalActivity);
    agent.transform.festivalActivity = invitation.festivalActivity;
    this.planStats.eventTrips += 1;
    this.scheduler.schedule(planned.plan);
    agent.runtime.navigationState = "requested";
    agent.runtime.destinationLocationId = planned.plan.toLocationId;
    return true;
  }

  /** Event bookkeeping lives behind one call so the crowd layer stays optional. */
  attachEventCrowd(crowd: EventCrowd | null): void {
    this.crowd = crowd;
  }

  /** Re-plan idle residents and release trips whose departure minute has come. */
  private planTrips(minuteOfDay: number, atMinute: number): void {
    for (const agent of this.agents.values()) {
      const state = agent.runtime.navigationState;
      if (state === "moving" || state === "requested" || state === "planning") continue;
      const retryAt = this.blockedUntil.get(agent.residentId);
      if (state === "blocked" && retryAt !== undefined && retryAt > atMinute) continue;
      // A look that ends in "nothing to do yet" is remembered, so a thousand idle
      // residents are not re-read five times a simulated minute for nothing.
      const deferred = this.planDeferUntil.get(agent.residentId);
      if (deferred !== undefined) {
        if (deferred > atMinute) continue;
        this.planDeferUntil.delete(agent.residentId);
      }

      const resident = this.context.residentsById.get(agent.residentId);
      if (!resident) continue;
      const schedule = this.context.schedulesByResidentId.get(resident.id);
      if (!schedule) continue;

      this.planStats.considered += 1;
      // Release a seat the moment the block changes, before the many early
      // returns below: a resident who went home would otherwise hold a tea-house
      // table all night and the town would run out of seats by the third day.
      this.director.sync(resident.id, minuteOfDay);
      const current = entryAt(schedule, minuteOfDay);
      const next = nextEntry(schedule, minuteOfDay);
      // The fair outranks the timetable: a household walks to the event when its
      // wave opens and walks home when the event closes, before the next block.
      if (this.eventTrip(agent, resident, current, minuteOfDay, atMinute)) continue;
      const untilNextBlock = Math.max(1, minutesUntil(minuteOfDay, next.startMinute));
      if (next.locationId === current.locationId) {
        this.planStats.sameLocation += 1;
        this.planDeferUntil.set(resident.id, atMinute + untilNextBlock);
        continue;
      }

      if (untilNextBlock > PLAN_LOOKAHEAD_MINUTES) {
        this.planStats.tooEarly += 1;
        this.planDeferUntil.set(resident.id, atMinute + untilNextBlock - PLAN_LOOKAHEAD_MINUTES);
        continue;
      }

      // The schedule names a kind of place; the director names the one with a
      // free seat. No seat anywhere means the resident stays where they are.
      const goal = this.director.goalForEntry(resident, next);
      if (!goal) {
        this.planStats.capacityDenied += 1;
        this.planDeferUntil.set(resident.id, atMinute + 5);
        continue;
      }

      // Rain empties the riverside walk and the market street. A leisure trip to an
      // open-air place waits it out; work, shopping and errands carry on.
      if (waitsOutWeather(this.weather, goal.activity, goal.locationId, this.context.locations)) {
        this.planStats.weatherSkipped += 1;
        this.planDeferUntil.set(resident.id, atMinute + 10);
        continue;
      }

      const fromLocationId = agent.runtime.currentLocationId ?? current.locationId;
      if (fromLocationId === goal.locationId) {
        this.planStats.sameLocation += 1;
        this.planDeferUntil.set(resident.id, atMinute + untilNextBlock);
        continue;
      }

      const fromNodeId =
        this.locations.nodeIdFor(fromLocationId) ?? this.locations.nodeIdFor(current.locationId);
      const toNodeId = this.locations.nodeIdFor(goal.locationId);
      if (!fromNodeId) this.planStats.missingFrom += 1;
      if (!toNodeId) this.planStats.missingTo += 1;
      if (!fromNodeId || !toNodeId) {
        blockAgent(agent, "no walk access to location", atMinute);
        this.blockedUntil.set(agent.residentId, atMinute + BLOCK_RETRY_MINUTES);
        continue;
      }

      // Neighbours leave within a few minutes of each other instead of on the
      // stroke of the hour, which is what turns a schedule into a stampede.
      const stagger = seededInt(`${this.town.config.seed}:stagger:${resident.id}:${next.id}`, -2, 5);
      const planned = planTravel(
        {
          residentId: resident.id,
          fromLocationId,
          toLocationId: goal.locationId,
          fromNodeId,
          toNodeId,
          activity: goal.activity,
          targetMinuteOfDay: next.startMinute + stagger,
          nowMinuteOfDay: minuteOfDay,
          speed: this.planningSpeed(agent),
        },
        this.query,
      );
      if (!planned.ok) {
        this.planStats.pathFailed += 1;
        blockAgent(agent, planned.reason, atMinute);
        this.blockedUntil.set(agent.residentId, atMinute + BLOCK_RETRY_MINUTES);
        continue;
      }
      this.planStats.planned += 1;
      this.scheduler.schedule(planned.plan);
      this.plannedGoals.set(resident.id, goal);
      agent.runtime.navigationState = "requested";
      agent.runtime.destinationLocationId = planned.plan.toLocationId;
    }

    for (const plan of this.scheduler.due(minuteOfDay)) {
      const agent = this.agents.get(plan.residentId);
      if (!agent || agent.runtime.navigationState === "moving") continue;
      this.scheduler.cancel(plan.residentId);
      this.blockedUntil.delete(plan.residentId);
      dispatchPlan(agent, plan, atMinute);
      this.noteDepartureLife(plan.fromLocationId, plan.residentId, atMinute);
      this.requestDoorAtBuilding(plan.fromLocationId, plan.residentId, atMinute);
      this.endSocial(plan.residentId, atMinute);
      const goal = this.plannedGoals.get(plan.residentId);
      if (goal) this.director.noteDeparted(plan.residentId, goal);
      this.plannedGoals.delete(plan.residentId);
      this.planStats.departed += 1;
      if (this.dispatchLog.length < 40) {
        this.dispatchLog.push({ residentId: plan.residentId, atMinute, from: plan.fromLocationId, to: plan.toLocationId, target: plan.targetMinuteOfDay, departure: plan.departureMinuteOfDay, travelSeconds: plan.travelSeconds, late: plan.late });
      }
    }

    for (const [residentId, agent] of this.agents) {
      if (agent.runtime.navigationState !== "requested") continue;
      if (this.scheduler.get(residentId)) continue;
      agent.runtime.navigationState = "idle";
      agent.runtime.destinationLocationId = null;
      this.eventVisits.delete(residentId);
      this.eventFestivals.delete(residentId);
      agent.transform.festivalActivity = undefined;
      if (this.eventReturns.delete(residentId)) this.crowd?.noteReturnFailed(residentId);
      this.director.noteStopped(residentId);
      this.plannedGoals.delete(residentId);
      agent.standStill();
    }
  }

  private stepAgents(simMinutes: number, atMinute: number): void {
    const steps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(simMinutes / 0.1)));
    const stepMinutes = simMinutes / steps;
    for (let step = 0; step < steps; step++) {
      this.rebuildGrid();
      for (const agent of this.agents.values()) this.stepAgent(agent, stepMinutes, atMinute);
    }
  }

  private stepAgent(agent: PedestrianAgent, stepMinutes: number, atMinute: number): void {
    const runtime = agent.runtime;
    if (runtime.navigationState !== "moving" || !agent.path) {
      agent.standStill();
      return;
    }
    const seconds = stepMinutes * 60;
    // Where the agent stands on the route right now; the position must follow the
    // polyline, never the previous frame, or the arrival snap becomes a teleport.
    const here = agent.sample(agent.travelled);
    const band = bandFor(Math.hypot(here.position.x - this.focus.x, here.position.z - this.focus.z), this.bands);
    // Only the band that is close enough to be read resolves neighbours. The others
    // keep their last pace and sidestep but still advance along the route, so no
    // walker is ever frozen or allowed to cut a corner.
    if (atMinute - agent.lastDetailedAt >= intervalFor(band, this.update) - 1e-9) {
      const avoidance = resolveAvoidance(agent.residentId, here.position, here.heading, this.grid);
      const crowd = crowdSpeedFactor(this.grid, here.position, agent.residentId);
      agent.pace = avoidance.speedFactor * crowd;
      agent.lateral = { x: avoidance.position.x - here.position.x, z: avoidance.position.z - here.position.z };
      agent.lastDetailedAt = atMinute;
      this.detailedSteps += 1;
      this.bandStats[band] += 1;
    }
    const metres = agent.speed * seconds * agent.pace * this.weatherSpeedFactor;
    if (metres > this.motionStats.maxMetres) {
      this.motionStats.maxMetres = metres;
      this.motionStats.maxMetresResident = agent.residentId;
      this.motionStats.maxStepMinutes = stepMinutes;
    }
    agent.travelled += metres;
    const next = agent.sample(agent.travelled);
    this.maybeRequestDoor(agent, atMinute, next.position);

    if (agent.travelled >= agent.path.totalDistance) {
      const destination = agent.runtime.destinationLocationId;
      agent.finishTrip(atMinute);
      this.openedDoorTrips.delete(agent.residentId);
      this.noteArrivalLife(agent.residentId, destination, atMinute);
      this.director.noteArrived(agent.residentId);
      const eventId = this.eventVisits.get(agent.residentId);
      if (eventId !== undefined) {
        this.eventVisits.delete(agent.residentId);
        this.eventFestivals.delete(agent.residentId);
        this.crowd?.noteArrived(agent.residentId, eventId, atMinute);
      } else if (this.eventReturns.delete(agent.residentId)) {
        this.crowd?.noteReturned(agent.residentId);
      }
      runtime.lateArrival = runtime.lateArrival || (runtime.estimatedArrivalAt !== undefined && atMinute > runtime.estimatedArrivalAt + 0.01);
      return;
    }

    agent.transform.position = {
      x: next.position.x + agent.lateral.x,
      y: next.position.y,
      z: next.position.z + agent.lateral.z,
    };
    agent.transform.rotation = turnToward(agent.transform.rotation, next.heading, seconds);
    agent.transform.walking = true;
    agent.transform.velocity = agent.speed * agent.pace * this.weatherSpeedFactor;
    agent.transform.movementState = "walking";
    agent.transform.animationPhase += metres * STRIDE_PHASE_PER_METRE;
    runtime.travelledDistance = agent.travelled;
    runtime.currentPointIndex = next.segmentIndex;
    runtime.distanceOnCurrentSegment = agent.travelled - (next.segmentStartDistance ?? 0);
  }

  /**
   * People who are standing still can end up talking. This is the only place a
   * conversation starts or ends, and it never changes a position: the walkers are
   * already parked, the director only turns them to face each other.
   */
  private stepSocial(atMinute: number, minuteOfDay: number): void {
    if (atMinute - this.lastSocialMinute < this.update.interactionUpdateInterval - 1e-9) return;
    this.lastSocialMinute = atMinute;
    const step = this.social.step(atMinute, this.socialCandidates(minuteOfDay));
    for (const interaction of step.finished) this.clearSocialKind(interaction);
    for (const interaction of step.started) {
      const agents = interaction.participantIds
        .map((residentId) => this.agents.get(residentId))
        .filter((agent): agent is PedestrianAgent => agent !== undefined);
      for (const agent of agents) {
        agent.transform.socialKind = interaction.kind;
        const others = agents.filter((other) => other !== agent);
        if (others.length === 0) continue;
        let x = 0;
        let z = 0;
        for (const other of others) {
          x += other.transform.position.x;
          z += other.transform.position.z;
        }
        const dx = x / others.length - agent.transform.position.x;
        const dz = z / others.length - agent.transform.position.z;
        if (Math.hypot(dx, dz) > 0.05) agent.transform.rotation = Math.atan2(dx, dz);
      }
    }
  }

  private socialCandidates(minuteOfDay: number): SocialCandidate[] {
    const candidates: SocialCandidate[] = [];
    for (const agent of this.agents.values()) {
      const state = agent.runtime.navigationState;
      if (state !== "arrived" && state !== "idle" && state !== "blocked") continue;
      const locationId = agent.runtime.currentLocationId;
      if (!locationId) continue;
      const resident = this.context.residentsById.get(agent.residentId);
      const schedule = this.context.schedulesByResidentId.get(agent.residentId);
      if (!resident || !schedule) continue;
      const workplaceLocationId = resident.workplaceId ? this.workplaceLocation.get(resident.workplaceId) : undefined;
      candidates.push({
        residentId: agent.residentId,
        locationId,
        activity: entryAt(schedule, minuteOfDay).activity,
        householdId: resident.householdId,
        workplaceId: resident.workplaceId,
        lifeStage: resident.lifeStage,
        atWorkplace: workplaceLocationId !== undefined && workplaceLocationId === locationId,
      });
    }
    return candidates;
  }

  private endSocial(residentId: string, atMinute: number): void {
    const interaction = this.social.releaseResident(residentId, atMinute);
    if (interaction) this.clearSocialKind(interaction);
  }

  private clearSocialKind(interaction: SocialInteraction): void {
    for (const residentId of interaction.participantIds) {
      const agent = this.agents.get(residentId);
      if (agent) agent.transform.socialKind = undefined;
    }
  }

  private rebuildGrid(): void {
    this.grid.clear();
    for (const agent of this.agents.values()) {
      this.grid.insert({
        residentId: agent.residentId,
        position: agent.transform.position,
        heading: agent.transform.rotation,
      });
    }
  }

  /** Who is doing what this minute, seat totals included; for the UI and tests. */
  activitySummary(minuteOfDay: number): ActivitySummary {
    return this.director.summary(minuteOfDay);
  }

  /**
   * The crowd panel's numbers: who walks, who stands, where the seats are.
   * "Visible" is deliberately absent — only the renderer knows the level of
   * detail a walker was drawn at.
   */
  crowdStats(minuteOfDay: number, atMinute: number): CrowdStats {
    return buildCrowdStats(
      this.director.summary(minuteOfDay),
      countMovement([...this.agents.values()].map((agent) => agent.transform)),
      this.social.summary(atMinute),
    );
  }

  /**
   * Where people are gathered right now, busiest first. "Gathered" means the
   * walker has stopped at a place — walkers in transit hold no spot.
   */
  gatherings(limit = 8): { locationId: string; count: number }[] {
    const tally = new Map<string, number>();
    for (const agent of this.agents.values()) {
      if (agent.transform.movementState === "walking") continue;
      const locationId = agent.runtime.currentLocationId;
      if (!locationId) continue;
      tally.set(locationId, (tally.get(locationId) ?? 0) + 1);
    }
    return [...tally.entries()]
      .map(([locationId, count]) => ({ locationId, count }))
      .sort((a, b) => b.count - a.count || a.locationId.localeCompare(b.locationId))
      .slice(0, limit);
  }

  /** Which relationship a resident is standing in right now, if any. */
  socialKindOf(residentId: string) {
    return this.social.kindOf(residentId);
  }

  /** How many conversations are running, of which kinds; for the UI and tests. */
  socialSummary(atMinute: number): SocialSummary {
    return this.social.summary(atMinute);
  }

  socialInteractions(): readonly SocialInteraction[] {
    return this.social.interactions();
  }

  /** Newest-first city events for the life panel and the debug bridge. */
  lifeEvents(limit = 12): LifeEvent[] {
    return this.life.recent(limit);
  }

  doorMetrics(): PedestrianDoorMetrics {
    return {
      requests: this.doorRequestCount,
      buildings: this.doorBuildings.size,
      suppressed: this.doorSuppressed,
      last: this.lastDoorRequest,
    };
  }

  private maybeRequestDoor(agent: PedestrianAgent, atMinute: number, point: { x: number; z: number }): void {
    const pathId = agent.runtime.pathId;
    const destination = agent.runtime.destinationLocationId;
    if (!pathId || !destination) return;
    if (this.openedDoorTrips.get(agent.residentId) === pathId) {
      this.doorSuppressed += 1;
      return;
    }
    const entrance = this.entranceByBuilding.get(destination);
    if (!entrance) return;
    if (Math.hypot(point.x - entrance.position.x, point.z - entrance.position.z) > DOOR_APPROACH_METRES) return;
    this.openedDoorTrips.set(agent.residentId, pathId);
    this.issueDoor(destination, agent.residentId, atMinute, entrance);
  }

  private requestDoorAtBuilding(buildingId: string, residentId: string, atMinute: number): void {
    const entrance = this.entranceByBuilding.get(buildingId);
    if (entrance) this.issueDoor(buildingId, residentId, atMinute, entrance);
  }

  private issueDoor(buildingId: string, residentId: string, atMinute: number, entrance: BuildingEntrance): void {
    const request: PedestrianDoorRequest = {
      buildingId,
      action: "open",
      source: "npc",
      atMinute,
      position: [entrance.position.x, 1.4, entrance.position.z],
      residentId,
    };
    this.doorRequestCount += 1;
    this.doorBuildings.add(buildingId);
    this.lastDoorRequest = request;
    this.doorSink?.(request);
    const label = this.context.locations.byId.get(buildingId)?.label ?? buildingId;
    this.life.push({ kind: "door-open", atMinute, residentId, buildingId, label: `开门 ${label}` });
  }

  private noteArrivalLife(residentId: string, locationId: string | null, atMinute: number): void {
    if (!locationId) return;
    const location = this.context.locations.byId.get(locationId);
    if (!location) return;
    let kind: LifeEvent["kind"];
    let label: string;
    if (this.context.locations.marketRoads.includes(locationId)) {
      kind = "market-browse";
      label = `逛市 ${location.label}`;
    } else if (location.kind === "building") {
      kind = "visit-enter";
      label = `到访 ${location.label}`;
    } else {
      return;
    }
    this.life.push({ kind, atMinute, residentId, buildingId: location.kind === "building" ? locationId : undefined, locationId, label });
  }

  /** Record a close the renderer actually performed, so the ring covers both halves of a door cycle. */
  noteDoorClosed(buildingId: string, atMinute: number): void {
    const location = this.context.locations.byId.get(buildingId);
    if (!location) return;
    this.life.push({ kind: "door-close", atMinute, buildingId, locationId: buildingId, label: `关门 ${location.label}` });
  }

  private noteDepartureLife(locationId: string, residentId: string, atMinute: number): void {
    const location = this.context.locations.byId.get(locationId);
    if (!location || location.kind !== "building") return;
    if (!location.archetype || !VENUE_ARCHETYPES.has(location.archetype)) return;
    this.life.push({ kind: "visit-leave", atMinute, residentId, buildingId: locationId, locationId, label: `离开 ${location.label}` });
  }

  planMetrics(): Record<string, number> {
    return { ...this.planStats };
  }

  dispatchHistory(): readonly { residentId: string; atMinute: number; from: string; to: string; target: number; departure: number; travelSeconds: number; late: boolean }[] {
    return this.dispatchLog;
  }

  motionMetrics(): Record<string, number | string> {
    return { ...this.motionStats };
  }

  /**
   * The camera's ground point, in world metres. Bands are measured from it, so
   * whatever is being watched keeps the fine update while the rest of the city
   * drops to the cheap cadence.
   */
  /** The engine feeds the current weather in before each advance. */
  setWeather(state: WeatherState | null): void {
    if (state?.type === this.weather?.type && state?.intensity === this.weather?.intensity) return;
    this.weather = state;
    this.weatherSpeedFactor = weatherEffects(state).walkSpeedFactor;
    this.weatherEtaDirty = true;
  }

  weatherState(): WeatherState | null {
    return this.weather;
  }

  setViewFocus(point: { x: number; z: number } | null): void {
    this.focus = point ? { x: point.x, z: point.z } : { x: 0, z: 0 };
  }

  bandMetrics(): Record<string, number> {
    return { ...this.bandStats, detailedSteps: this.detailedSteps };
  }

  get updateConfig(): SimulationUpdateConfig {
    return { ...this.update };
  }

  get currentMinute(): number {
    return this.lastAtMinute;
  }
}

function presetFor(resident: Resident, workplace: Workplace | undefined, business: Business | undefined): CharacterPreset {
  if (resident.lifeStage === "child") return "child";
  if (resident.lifeStage === "elder") return "elder";
  if (!workplace) return "resident";
  if (workplace.type === "dock") return "boatman";
  if (workplace.type === "workshop") return "carpenter";
  if (workplace.type === "street") return "porter";
  if (workplace.type === "yamen") return "merchant";
  if (workplace.type === "school") return "scholar";
  if (workplace.type === "temple") return "monk";
  if (business && business.ownerIds.includes(resident.id)) return "merchant";
  return "assistant";
}