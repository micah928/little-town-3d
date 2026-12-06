import { SimulationClock } from "../clock/simulation-clock";
import type { ClockSpeed } from "../clock/clock-types";
import { MINUTES_PER_DAY, toSimulationTime, type SimulationTime } from "../clock/clock-types";
import { buildCalendarSnapshot } from "../calendar/calendar";
import { almanacAt } from "../almanac";
import type { ClockSettings } from "../almanac/almanac-types";
import type { Resident } from "../residents/resident-types";
import type { ResidentNavigationRequest, ResidentRuntimeState } from "./runtime-types";
import { navigationRequestFor } from "./activity-resolver";
import { ResidentScheduler } from "./resident-scheduler";
import {
  buildBuildingStats,
  buildBusinessSnapshots,
  buildResidentRows,
  buildResidentSnapshot,
  buildTownSnapshot,
  type SnapshotSources,
} from "./simulation-snapshot";
import type {
  BuildingActivityStats,
  BusinessSnapshot,
  ResidentListRow,
  ResidentSnapshot,
  TownSimulationSnapshot,
} from "./simulation-snapshot-types";
import type { SimulationContext } from "../simulation-context";
import type {
  PedestrianSource,
  PedestrianSummary,
  PedestrianTransform,
  ResidentNavigationRuntime,
  ResidentNavigationView,
} from "../pedestrians/pedestrian-types";
import type { NavigationPath, PathCacheStats } from "../navigation/pathfinding-types";
import { emptyCacheStats } from "../navigation/pathfinding-types";
import type { TransportSource, TransportSummary } from "../transport-runtime";
import type { VehicleTransform } from "../vehicles/vehicle-types";
import type { BoatTransform } from "../boats/boat-types";
import type { LogisticsStats } from "../logistics/logistics-types";
import { emptyLogisticsStats } from "../logistics/logistics-types";
import type { TrafficStats } from "../traffic/traffic-types";
import { emptyTrafficStats } from "../traffic/traffic-types";
import { WeatherTimeline } from "../weather/weather-timeline";
import type { WeatherSnapshot, WeatherType } from "../weather/weather-types";
import type { CityEventSnapshot, CityEventSource } from "../events/event-types";
import type { MarketStallSnapshot, MarketStallSource } from "../events/stall-system";
import { festivalShoppingEffect } from "../events/festival-demand";
import {
  FestivalPresentationController,
  type FestivalPresentationState,
} from "../events/festival-presentation";
import {
  riverOperationsPolicy,
  type RiverOperationsPolicy,
} from "../events/river-operations";
import type { UrbanEcology } from "../ecology/urban-ecology";
import type { EcologySnapshot } from "../ecology/ecology-types";
import type { EconomySource } from "../economy/economy-runtime";
import type { EconomySnapshot, EconomySummary } from "../economy/economy-types";

export interface SimulationEngineOptions {
  startMinuteOfDay?: number;
  /** Absolute minute since day 1 00:00; used to open on a later calendar day. */
  startTotalMinutes?: number;
  speed?: ClockSpeed;
  /** Debug override: hold one sky for the whole run. */
  forcedWeather?: WeatherType;
  /** Historical or wall-clock mode, time zone and almanac anchor. */
  settings?: ClockSettings;
}

/**
 * Owns the running city: the clock, the resident states it drives, and the
 * read-only snapshots the UI renders. Nothing here touches Three.js.
 */
export class SimulationEngine {
  readonly clock: SimulationClock;
  readonly context: SimulationContext;
  /** Seeded sky; every look-up is derived from the clock, so saves need no weather record. */
  readonly weather: WeatherTimeline;
  private readonly scheduler: ResidentScheduler;
  private readonly states: Map<string, ResidentRuntimeState>;
  private readonly unsubscribe: () => void;
  /** Attached by the bootstrap once the walk network exists; null until then. */
  private pedestrianSource: PedestrianSource | null = null;
  /** Carts, boats and cargo; attached after the pedestrian source exists. */
  private transportSource: TransportSource | null = null;
  /** Shops, stock, money and purchase orders; attached after transport exists. */
  private economySource: EconomySource | null = null;
  /** Planned festivals and public events; ticked before the walkers move. */
  private eventSource: CityEventSource | null = null;
  private stallSource: MarketStallSource | null = null;
  /** The one presentation contract behind every festival visual. */
  private readonly festivalPresentation = new FestivalPresentationController();
  /** Current river state, resolved from ice, active festivals and the hour. */
  private riverPolicy: RiverOperationsPolicy = {
    level: "normal",
    serviceFactor: 1,
    closed: false,
    reason: "常行",
  };
  /** Watches the city and books events when a measured condition crosses a threshold. */
  private ecology: UrbanEcology | null = null;
  /** Continuous simulated minutes for pedestrians; the clock only steps whole minutes. */
  private pedestrianMinute: number;
  /**
   * Sub-minute fast-forward requests accumulate here. Without it a run of
   * 0.1-minute nudges moved pedestrians while the visible clock stood still.
   */
  private clockRemainder = 0;

  constructor(context: SimulationContext, options: SimulationEngineOptions = {}) {
    this.context = context;
    this.clock = new SimulationClock({
      startMinuteOfDay: options.startMinuteOfDay,
      startTotalMinutes: options.startTotalMinutes,
      speed: options.speed,
      settings: options.settings,
    });
    this.pedestrianMinute = this.clock.totalMinutes;
    this.weather = new WeatherTimeline({
      seed: context.town.config.seed,
      startMinute: this.clock.totalMinutes,
      forced: options.forcedWeather,
    });
    this.scheduler = new ResidentScheduler(context.world.residents, context.world.schedules);
    this.states = new Map();
    this.syncAll();
    this.unsubscribe = this.clock.on("clock-tick", ({ time }) => this.applyMinute(time));
  }

  get time(): SimulationTime {
    return this.clock.time;
  }

  get paused(): boolean {
    return this.clock.paused;
  }

  get speed(): number {
    return this.clock.speed;
  }

  pause(): void {
    this.clock.pause();
  }

  resume(): void {
    this.clock.resume();
  }

  setSpeed(speed: ClockSpeed): void {
    this.clock.setSpeed(speed);
  }

  /** Switch historical/realtime, time zone or almanac anchor at runtime. */
  setClockSettings(settings: ClockSettings): void {
    this.clock.setSettings(settings);
    if (this.clock.realtime) this.pedestrianMinute = this.clock.totalMinutes;
    this.syncAll();
  }

  advanceRealMs(elapsedMs: number): number {
    const advanced = this.clock.advanceRealMs(elapsedMs);
    if (this.clock.paused === false && elapsedMs > 0) {
      // Pedestrians move on continuous simulated time; the clock only steps whole
      // minutes, so motion uses its own fractional accumulator at the same rate.
      // In realtime mode the wall clock sets the pace, so motion follows the
      // minutes the clock actually took instead of the frame time.
      const simMinutes = this.clock.realtime
        ? advanced
        : (elapsedMs * this.clock.speed) / 1000;
      this.advanceSources(simMinutes);
    }
    if (advanced > 0 && this.clock.paused === false) this.syncAll();
    return advanced;
  }

  fastForward(minutes: number): number {
    const before = this.clock.totalMinutes;
    const request = Math.max(0, minutes);
    this.clockRemainder += request;
    const whole = Math.floor(this.clockRemainder);
    this.clockRemainder -= whole;
    if (whole > 0) this.clock.fastForward(whole);
    this.advanceSources(request);
    this.syncAll();
    return this.clock.totalMinutes - before;
  }

  /**
   * One minute-by-minute queue for every attached system. A frame that spans
   * several minutes therefore sees exactly what a fast-forward sees: the event
   * and ecology sources get ticked for each minute in between instead of once at
   * the end, which is what kept the festival crowd a resident apart on the two
   * paths. The economy also reads resident positions to decide who is behind a
   * counter, so walkers and shops have to step together.
   */
  private advanceSources(simMinutes: number): void {
    if (!Number.isFinite(simMinutes) || simMinutes <= 0) return;
    let remaining = simMinutes;
    while (remaining > 1e-9) {
      const chunk = Math.min(1, remaining);
      this.pedestrianMinute += chunk;
      this.applyWeather(this.pedestrianMinute);
      this.eventSource?.tick(this.pedestrianMinute);
      this.applyEvents();
      this.applyRiverOperations(this.pedestrianMinute);
      this.ecology?.tick(this.pedestrianMinute);
      this.pedestrianSource?.advance(chunk, this.pedestrianMinute);
      this.transportSource?.advance(chunk, this.pedestrianMinute);
      this.economySource?.advance(chunk, this.pedestrianMinute);
      remaining -= chunk;
    }
  }

  /**
   * Read the current minute without advancing it. A city opened while paused at
   * a festival must already have that window's bookings, stalls and river state;
   * waiting for the next whole minute leaves the street empty until the viewer
   * moves the clock.
   */
  refreshAtCurrentMinute(): void {
    this.applyWeather(this.pedestrianMinute);
    this.eventSource?.tick(this.pedestrianMinute);
    this.applyEvents();
    this.applyRiverOperations(this.pedestrianMinute);
    this.ecology?.tick(this.pedestrianMinute);
    this.syncAll();
  }

  /** The sky at an absolute minute, for the UI and the snapshot. */
  weatherSnapshot(totalMinutes = this.pedestrianMinute): WeatherSnapshot {
    return this.weather.snapshotAt(totalMinutes);
  }

  /** Debug switch: pin one weather type, or null to release it to the seed. */
  forceWeather(type: WeatherType | null): void {
    this.weather.force(type);
    this.applyWeather(this.pedestrianMinute);
    this.syncAll();
  }

  /**
   * Hands the shops the market-day overlay. It is read from the live events, so a
   * festival that is postponed or cancelled stops shifting demand on its own.
   */
  private applyEvents(): void {
    const events = this.eventSource?.all?.();
    if (!events) return;
    this.economySource?.setFestivalEffect?.(festivalShoppingEffect(events));
  }

  private applyWeather(minute: number): void {
    const state = this.weather.stateAt(minute);
    const iceCoverage = this.weather.climateFor(minute).iceCoverage;
    this.transportSource?.setIceCoverage?.(iceCoverage);
    this.pedestrianSource?.setWeather?.(state);
    this.economySource?.setWeather?.(state);
    this.applyRiverOperations(minute, iceCoverage);
  }

  private applyRiverOperations(minute: number, iceCoverage = this.weather.climateFor(minute).iceCoverage): void {
    const minuteOfDay = ((minute % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const policy = riverOperationsPolicy(
      this.festivalPresentation.at(minute),
      iceCoverage,
      minuteOfDay,
    );
    this.riverPolicy = policy;
    this.transportSource?.setRiverPolicy?.(policy);
  }

  /** Presentation rows for the current observance; snapshots and renderers share them. */
  festivalStates(atMinute = this.pedestrianMinute): FestivalPresentationState[] {
    return this.festivalPresentation.at(atMinute);
  }

  riverOperations(): RiverOperationsPolicy {
    return this.riverPolicy;
  }

  attachPedestrianSource(source: PedestrianSource | null): void {
    this.pedestrianSource = source;
  }

  attachTransportSource(source: TransportSource | null): void {
    this.transportSource = source;
    this.applyRiverOperations(this.pedestrianMinute);
  }

  attachEconomySource(source: EconomySource | null): void {
    this.economySource = source;
  }

  attachEventSource(source: CityEventSource | null): void {
    this.eventSource = source;
    this.applyRiverOperations(this.pedestrianMinute);
  }

  /** Event windows as of the current walker minute; undefined before attach. */
  eventSnapshot(atMinute = this.pedestrianMinute): CityEventSnapshot | undefined {
    return this.eventSource?.eventSnapshot(atMinute);
  }

  /** Temporary market stalls are owned by the event layer; the engine only reads them. */
  attachStallSource(source: MarketStallSource | null): void {
    this.stallSource = source;
  }

  stallSnapshot(): MarketStallSnapshot[] | undefined {
    return this.stallSource?.snapshot();
  }

  attachEcology(ecology: UrbanEcology | null): void {
    this.ecology = ecology;
  }

  ecologySnapshot(): EcologySnapshot | undefined {
    return this.ecology?.snapshot();
  }

  economySummary(): EconomySummary | null {
    return this.economySource?.summary() ?? null;
  }

  economySnapshot(): EconomySnapshot | null {
    return this.economySource?.snapshot() ?? null;
  }

  economyBusinesses(): ReturnType<EconomySource["businessRows"]> {
    return this.economySource?.businessRows() ?? [];
  }

  vehicleTransforms(): VehicleTransform[] {
    return this.transportSource?.vehicleTransforms() ?? [];
  }

  boatTransforms(): BoatTransform[] {
    return this.transportSource?.boatTransforms() ?? [];
  }

  vehicleTransform(vehicleId: string): VehicleTransform | undefined {
    return this.vehicleTransforms().find((item) => item.vehicleId === vehicleId);
  }

  boatTransform(boatId: string): BoatTransform | undefined {
    return this.boatTransforms().find((item) => item.boatId === boatId);
  }

  transportSummary(): TransportSummary | null {
    return this.transportSource?.summary() ?? null;
  }

  logisticsStats(): LogisticsStats {
    return this.transportSource?.logisticsStats() ?? emptyLogisticsStats();
  }

  trafficStats(): TrafficStats {
    return this.transportSource?.trafficStats() ?? emptyTrafficStats();
  }

  pedestrianTransforms(): PedestrianTransform[] {
    return this.pedestrianSource?.transforms() ?? [];
  }

  pedestrianTransform(residentId: string): PedestrianTransform | undefined {
    return this.pedestrianSource?.transform(residentId);
  }

  pedestrianSummary(): PedestrianSummary {
    return (
      this.pedestrianSource?.summary() ?? { total: 0, moving: 0, waiting: 0, standing: 0, arrived: 0, blocked: 0 }
    );
  }

  navigationRuntime(residentId: string): ResidentNavigationRuntime | undefined {
    return this.pedestrianSource?.navigationRuntime(residentId);
  }

  navigationView(residentId: string): ResidentNavigationView | undefined {
    return this.pedestrianSource?.navigationView(residentId);
  }

  navigationPathFor(residentId: string): NavigationPath | undefined {
    return this.pedestrianSource?.pathFor(residentId);
  }

  pathfindingStats(): PathCacheStats {
    return this.pedestrianSource?.stats() ?? emptyCacheStats();
  }

  /** Recompute every resident against the clock; cheap at this population size. */
  syncAll(): void {
    const total = this.clock.totalMinutes;
    for (const resident of this.context.world.residents) {
      const state = this.scheduler.stateAt(resident, total);
      if (state) this.states.set(resident.id, state);
    }
  }

  /** A single clock tick only touches residents whose block starts at that minute. */
  private applyMinute(time: SimulationTime): void {
    const total = time.totalMinutes;
    for (const residentId of this.scheduler.residentIdsAtBoundary(time.minuteOfDay)) {
      const resident = this.context.residentsById.get(residentId);
      if (!resident) continue;
      const state = this.scheduler.stateAt(resident, total);
      if (state) this.states.set(residentId, state);
    }
  }

  stateOf(residentId: string): ResidentRuntimeState | undefined {
    return this.states.get(residentId);
  }

  snapshot(selectedResidentId?: string): TownSimulationSnapshot {
    return buildTownSnapshot(this.sources(), selectedResidentId);
  }

  residentSnapshot(residentId: string): ResidentSnapshot | undefined {
    return buildResidentSnapshot(this.sources(), residentId);
  }

  businessSnapshots(): BusinessSnapshot[] {
    return buildBusinessSnapshots(this.sources());
  }

  /** Flat rows for the resident list; filtering belongs to the UI. */
  residentRows(): ResidentListRow[] {
    return buildResidentRows(this.sources());
  }

  buildingStatsFor(buildingId: string): BuildingActivityStats {
    return buildBuildingStats(this.sources(), buildingId);
  }

  buildingStats(buildingId: string): BuildingActivityStats {
    return buildBuildingStats(this.sources(), buildingId);
  }

  /** Every resident currently waiting for a walker; Phase 4 consumes these. */
  navigationRequests(): ResidentNavigationRequest[] {
    const total = this.clock.totalMinutes;
    const requests: ResidentNavigationRequest[] = [];
    for (const state of this.states.values()) {
      const request = navigationRequestFor(state, total);
      if (request) requests.push(request);
    }
    return requests.sort((a, b) => a.residentId.localeCompare(b.residentId));
  }

  residents(): Resident[] {
    return this.context.world.residents;
  }

  dispose(): void {
    this.unsubscribe();
    this.clock.pause();
  }

  private sources(): SnapshotSources {
    const total = this.clock.totalMinutes;
    const minuteOfDay = ((total % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const walkers = this.pedestrianSource;
    return {
      time: toSimulationTime(total),
      minuteOfDay,
      residents: this.context.world.residents,
      households: this.context.world.households,
      businesses: this.context.world.businesses,
      workplaces: this.context.world.workplaces,
      schedules: this.context.schedulesByResidentId,
      states: this.states,
      relations: this.context.relations,
      locations: this.context.locations,
      residentsById: this.context.residentsById,
      householdById: this.context.householdsById,
      workplaceById: this.context.workplacesById,
      navigation: walkers ?? undefined,
      route: walkers
        ? (residentId: string) => {
            const view = walkers.navigationView(residentId);
            if (!view) return undefined;
            const points = walkers.pathFor(residentId)?.points ?? [];
            const end = points[points.length - 1];
            return {
              remainingDistance: view.remainingDistance,
              currentPoint: { x: view.currentPoint.x, z: view.currentPoint.z },
              end: end ? { x: end.x, z: end.z } : undefined,
            };
          }
        : undefined,
      crowd: walkers?.crowdStats
        ? () => walkers.crowdStats!(minuteOfDay, this.pedestrianMinute)
        : undefined,
      gatherings: walkers?.gatherings ? () => walkers.gatherings!() : undefined,
      lifeEvents: walkers?.lifeEvents ? () => walkers.lifeEvents!() : undefined,
      socialKind: walkers?.socialKindOf ? (residentId: string) => walkers.socialKindOf!(residentId) : undefined,
      buildings: this.context.town.buildings,
      calendar: buildCalendarSnapshot(total, undefined, this.clock.settings.almanac),
      almanac: almanacAt(total, this.clock.settings.almanac),
      weather: this.weather.snapshotAt(total),
      events: this.eventSource?.eventSnapshot(total),
      stalls: this.stallSource?.snapshot(),
      ecology: this.ecology?.snapshot(),
      festivalPresentation: this.festivalPresentation.at(total),
      riverPolicy: this.riverPolicy,
    };
  }
}
