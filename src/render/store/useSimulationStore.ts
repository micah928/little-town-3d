import { create } from "zustand";
import type { TownWorld } from "../../world/types";
import { initializeTownSimulation, type TownSimulation } from "../../simulation/initialize-town-simulation";
import type {
  ResidentListRow,
  TownSimulationSnapshot,
} from "../../simulation/runtime/simulation-snapshot-types";
import { DEFAULT_START_MINUTE_OF_DAY, type ClockSpeed } from "../../simulation/clock/clock-types";
import type { ClockSettings, GregorianDate } from "../../simulation/almanac/almanac-types";
import type { WeatherType } from "../../simulation/weather/weather-types";
import { DEFAULT_CLOCK_SETTINGS } from "../../simulation/clock/clock-types";
import { minuteForGregorian } from "../../simulation/almanac/gregorian";
import { gregorianForLunar } from "../../simulation/almanac";
import { dayIndexFor } from "../../simulation/calendar/calendar";
import { MINUTES_PER_DAY } from "../../simulation/calendar/calendar-types";
import { usePedestrianUiStore } from "../../ui/stores/pedestrian-ui-store";
import { useTransportUiStore } from "../../ui/stores/transport-ui-store";
import { bootSimulation, pendingRestore, useTownStore } from "./useTownStore";
import { bootFail, bootStage } from "../../boot/boot-progress";

interface SimulationState {
  simulation: TownSimulation | null;
  snapshot: TownSimulationSnapshot | null;
  rows: ResidentListRow[];
  selectedResidentId: string | null;
  paused: boolean;
  speed: number;
  /** The clock's own settings, mirrored so the time-travel panel reads one truth. */
  clock: ClockSettings;
  error: string | null;

  selectResident: (id: string | null) => void;
  setPaused: (paused: boolean) => void;
  togglePause: () => void;
  setSpeed: (speed: number) => void;
  fastForward: (minutes: number) => void;
  /** Jump to a minute of day by replaying forward in one-minute steps. */
  seekToMinute: (minuteOfDay: number) => void;
  /** Sub-minute nudge: the clock keeps whole minutes but walkers advance. */
  advanceMinutes: (minutes: number) => void;
  followResident: (id: string | null) => void;
  /** Replay a restored save forward in chunks so the page keeps painting. */
  replayTo: (targetMinutes: number, onProgress?: (done: number, total: number) => void) => Promise<void>;
  /** Switch historical/realtime, time zone or anchor without rebuilding the city. */
  setClockSettings: (settings: ClockSettings) => void;
  /**
   * One atomic date+clock hop: the new simulation is prepared while the old one
   * still owns the screen, then swapped in a single commit. On failure the old
   * city keeps running untouched.
   */
  applyTimeTravel: (date: GregorianDate, minuteOfDay: number, settings?: ClockSettings) => boolean;
  /**
   * Jump to an absolute date and minute of day. The city is rebuilt with its
   * schedules read at that instant — a hop of a year cannot be replayed minute
   * by minute, so the town opens there instead of pretending to have lived it.
   */
  travelTo: (date: GregorianDate, minuteOfDay: number) => boolean;
  refresh: () => void;
}

/** Minutes replayed between yields; a day of replay is ~80 ms of simulation work. */
const REPLAY_CHUNK = 240;

/** First load opens on the 1101 Mid-Autumn evening; URL ?day/?at still win. */
const MID_AUTUMN_DATE = gregorianForLunar(1101, 8, 15, false) ?? { year: 1101, month: 9, day: 16 };
const MID_AUTUMN_START_DAY = dayIndexFor(MID_AUTUMN_DATE.year, MID_AUTUMN_DATE.month, MID_AUTUMN_DATE.day) + 1;
const MID_AUTUMN_START_MINUTE = 18 * 60;

/**
 * The React bridge to the simulation. The engine owns every resident; this store
 * only mirrors the snapshot the runner publishes (twice a second by default) so
 * panels never read live simulation objects.
 */
export const useSimulationStore = create<SimulationState>((set, get) => ({
  simulation: null,
  snapshot: null,
  rows: [],
  selectedResidentId: null,
  paused: false,
  speed: 1,
  clock: DEFAULT_CLOCK_SETTINGS,
  error: null,

  selectResident: (id) => {
    set({ selectedResidentId: id });
    get().refresh();
  },
  setPaused: (paused) => {
    const sim = get().simulation;
    if (!sim) return;
    // Realtime is a wall-clock follower; a frozen snapshot would immediately
    // disagree with the clock, so ordinary pause is rejected at the source.
    if (get().clock.mode === "realtime") {
      set({ paused: false });
      return;
    }
    if (paused) sim.engine.pause();
    else sim.engine.resume();
    set({ paused });
    get().refresh();
  },
  togglePause: () => get().setPaused(!get().paused),
  setSpeed: (speed) => {
    const sim = get().simulation;
    if (!sim || get().clock.mode === "realtime") return;
    sim.engine.setSpeed(speed as ClockSpeed);
    set({ speed });
    get().refresh();
  },
  fastForward: (minutes) => {
    const sim = get().simulation;
    if (!sim) return;
    sim.engine.fastForward(minutes);
    get().refresh();
  },
  seekToMinute: (minuteOfDay) => {
    const sim = get().simulation;
    if (!sim) return;
    const target = Math.round(minuteOfDay);
    const current = Math.round(sim.engine.clock.totalMinutes % 1440);
    const delta = ((target - current) % 1440 + 1440) % 1440;
    for (let step = 0; step < delta; step++) sim.engine.fastForward(1);
    get().refresh();
  },
  advanceMinutes: (minutes) => {
    const sim = get().simulation;
    if (!sim || !Number.isFinite(minutes) || minutes <= 0) return;
    sim.engine.fastForward(minutes);
    get().refresh();
  },
  followResident: (id) => {
    if (id) useSimulationStore.getState().selectResident(id);
    usePedestrianUiStore.getState().setFollowResident(id);
  },
  replayTo: async (targetMinutes, onProgress) => {
    const sim = get().simulation;
    if (!sim) return;
    const total = Math.max(0, Math.round(targetMinutes - sim.engine.clock.totalMinutes));
    for (let done = 0; done < total; done += REPLAY_CHUNK) {
      const take = Math.min(REPLAY_CHUNK, total - done);
      for (let step = 0; step < take; step++) sim.engine.fastForward(1);
      onProgress?.(done + take, total);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    get().refresh();
  },
  setClockSettings: (settings) => {
    const sim = get().simulation;
    if (!sim) return;
    sim.engine.setClockSettings(settings);
    set({ clock: settings });
    get().refresh();
  },
  applyTimeTravel: (date, minuteOfDay, settings) => {
    const clock = settings ?? get().clock;
    const { paused, speed } = get();
    const minute = ((Math.round(minuteOfDay) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const target = minuteForGregorian(date, minute, clock.almanac);
    if (!Number.isFinite(target) || target < 0) return false;
    return (
      startSimulation(minute, target, clock, {
        paused,
        speed: speed as ClockSpeed,
        forcedWeather: bootSimulation.forcedWeather,
      }) !== null
    );
  },
  travelTo: (date, minuteOfDay) => get().applyTimeTravel(date, minuteOfDay),
  refresh: () => {
    const sim = get().simulation;
    if (!sim) return;
    set({
      snapshot: sim.engine.snapshot(get().selectedResidentId ?? undefined),
      rows: sim.engine.residentRows(),
    });
  },
}));

let simulation: TownSimulation | null = null;
let appliedWorld: TownWorld | null = null;
let bootPending = true;

/**
 * Open the city at one absolute minute. Shared by the world hook and the
 * time-travel panel so both publish through the same runner subscription.
 */
function startSimulation(
  startMinuteOfDay: number,
  startTotalMinutes: number | undefined,
  clockSettings: ClockSettings,
  options: { paused?: boolean; speed?: ClockSpeed; forcedWeather?: WeatherType } = {},
): TownSimulation | null {
  const world = useTownStore.getState().world;
  let next: TownSimulation | null = null;
  try {
    // Prepare the new city without touching the running one. The swap below is
    // synchronous, so React never observes a hole between the two simulations.
    next = initializeTownSimulation(world, {
      startMinuteOfDay,
      startTotalMinutes,
      clockSettings,
      forcedWeather: options.forcedWeather,
    });
    const active = next;
    // A time adjustment must not silently resume a paused city or change its
    // speed; the rebuilt engine starts in the state the controls show.
    active.engine.setSpeed(options.speed ?? 1);
    if (options.paused) active.engine.pause();
    active.runner.subscribe((snapshot) => {
      if (simulation !== active) return;
      useSimulationStore.setState({
        snapshot,
        rows: active.engine.residentRows(),
        paused: active.engine.paused,
        speed: active.engine.speed,
      });
    });

    const previous = simulation;
    // Only one runner may tick at a time: stop the old loop before the new one
    // starts, and put it back if the new loop cannot start.
    previous?.runner.stop();
    try {
      active.runner.start();
    } catch (error) {
      previous?.runner.start();
      throw error;
    }
    simulation = active;
    previous?.engine.dispose();
    useSimulationStore.setState({
      simulation: active,
      snapshot: active.engine.snapshot(),
      rows: active.engine.residentRows(),
      error: null,
      paused: active.engine.paused,
      speed: active.engine.speed,
      clock: active.engine.clock.settings,
    });
    return active;
  } catch (error) {
    // The old simulation was never stopped or disposed; leave its snapshot and
    // controls exactly as they were and report the failed hop beside them.
    next?.runner.stop();
    next?.engine.dispose();
    useSimulationStore.setState({
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

function attach(world: TownWorld): void {
  if (world === appliedWorld) return;
  appliedWorld = world;
  if (simulation) {
    simulation.runner.stop();
    simulation.engine.dispose();
    simulation = null;
  }
  try {
    const first = bootPending;
    bootPending = false;
    const restore = pendingRestore.current;
    pendingRestore.current = null;
    const defaultMidAutumn = first && bootSimulation.startDay === undefined && bootSimulation.startMinuteOfDay === undefined;
    const startMinuteOfDay = restore
      ? restore.startMinuteOfDay
      : first
        ? bootSimulation.startMinuteOfDay ?? (defaultMidAutumn ? MID_AUTUMN_START_MINUTE : DEFAULT_START_MINUTE_OF_DAY)
        : DEFAULT_START_MINUTE_OF_DAY;
    const startDay = first ? bootSimulation.startDay ?? (defaultMidAutumn ? MID_AUTUMN_START_DAY : 1) : 1;
    if (first) bootStage(40, "安置百业", "正在唤醒城中居民");
    const next = initializeTownSimulation(world, {
      startMinuteOfDay,
      startTotalMinutes: startDay > 1 ? (startDay - 1) * MINUTES_PER_DAY + startMinuteOfDay : undefined,
      forcedWeather: first ? bootSimulation.forcedWeather : undefined,
      // A save carries its own clock; replaying it must not silently fall back to the default.
      clockSettings: restore ? restore.clock : undefined,
    });
    simulation = next;
    if (first) bootStage(58, "市井初醒", "正在点算货殖与舟楫");
    // A restored city must not tick while the UI replays it; the panel resumes on request.
    if (restore) next.engine.pause();
    if (first && bootSimulation.warmup > 0) {
      for (let step = 0; step < bootSimulation.warmup; step++) next.engine.fastForward(1);
    }
    if (first && bootSimulation.pause) next.engine.pause();
    if (first && bootSimulation.follow) {
      usePedestrianUiStore.getState().setFollowResident(bootSimulation.follow);
    }
    if (first && bootSimulation.followVehicle) {
      useTransportUiStore.getState().setFollowVehicle(bootSimulation.followVehicle);
    }
    if (first && bootSimulation.followBoat) {
      useTransportUiStore.getState().setFollowBoat(bootSimulation.followBoat);
    }
    next.runner.subscribe((snapshot) => {
      useSimulationStore.setState({
        snapshot,
        rows: next.engine.residentRows(),
        paused: next.engine.paused,
        speed: next.engine.speed,
      });
    });
    next.runner.start();
    useSimulationStore.setState({
      simulation: next,
      snapshot: next.engine.snapshot(),
      rows: next.engine.residentRows(),
      error: null,
      selectedResidentId: first ? bootSimulation.follow ?? null : null,
      paused: next.engine.paused,
      speed: next.engine.speed,
      clock: next.engine.clock.settings,
    });
  } catch (error) {
    bootFail(error);
    useSimulationStore.setState({
      simulation: null,
      snapshot: null,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

// Boot from the current town and follow every regenerate / style switch.
attach(useTownStore.getState().world);
useTownStore.subscribe((state) => attach(state.world));
