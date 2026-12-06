import { generateTown } from "../../world/generation";
import { DEFAULT_TOWN_CONFIG, type TownConfig } from "../../world/config";
import type { TownWorld } from "../../world/types";
import { DEFAULT_CLOCK_SETTINGS } from "../clock/clock-types";
import type { ClockSettings } from "../almanac/almanac-types";
import { initializeTownSimulation, type TownSimulation } from "../initialize-town-simulation";

/**
 * A save is the recipe plus the clock, not a dump of ten thousand objects.
 *
 * The whole city is deterministic from its seed and config, so a save only has
 * to remember what was asked for and how long it has been running. Restoring
 * rebuilds the same town and replays the minutes, which is why resident ids,
 * households, jobs, inventories and ledgers all come back identical instead of
 * drifting from a partial copy.
 *
 * Version 2 adds the clock settings (mode, time zone, almanac anchor): the same
 * minute count means a different date under a different anchor, so the settings
 * are part of the recipe. Version 1 files still load and are read as historical
 * mode on the default anchor.
 */
export interface SimulationSave {
  version: 2;
  seed: string;
  stylePreset?: TownConfig["stylePreset"];
  width: number;
  depth: number;
  targetPopulation?: number;
  startMinuteOfDay: number;
  /** Simulated minutes since the anchor 00:00. */
  totalMinutes: number;
  clock: ClockSettings;
}

/** Days a restore will replay before refusing; a week is the acceptance run. */
export const MAX_REPLAY_DAYS = 14;

export function captureSimulationSave(
  config: TownConfig,
  startMinuteOfDay: number,
  totalMinutes: number,
  clock: ClockSettings = DEFAULT_CLOCK_SETTINGS,
): SimulationSave {
  return {
    version: 2,
    seed: config.seed,
    stylePreset: config.stylePreset,
    width: config.width,
    depth: config.depth,
    targetPopulation: config.population?.targetPopulation,
    startMinuteOfDay: clampMinute(startMinuteOfDay),
    totalMinutes: Math.max(clampMinute(startMinuteOfDay), Math.round(totalMinutes)),
    clock: normalizeClock(clock),
  };
}

/** Minutes a restore has to replay to reach the saved moment. */
export function replayMinutes(save: SimulationSave): number {
  return Math.max(0, Math.round(save.totalMinutes) - clampMinute(save.startMinuteOfDay));
}

/** Rebuild the config a save was taken from, keeping the optional population policy. */
export function saveConfig(save: SimulationSave): TownConfig {
  const config: TownConfig = {
    ...DEFAULT_TOWN_CONFIG,
    seed: save.seed,
    width: save.width,
    depth: save.depth,
  };
  if (save.stylePreset) config.stylePreset = save.stylePreset;
  if (typeof save.targetPopulation === "number") {
    config.population = { targetPopulation: save.targetPopulation, areaPerResident: 8.5, maxHouseholdsPerBuilding: 8 };
  }
  return config;
}

/** Reject anything that has drifted or was written by another version. */
export function parseSimulationSave(value: unknown): SimulationSave | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<SimulationSave>;
  const version = (value as { version?: number }).version;
  if (version !== 1 && version !== 2) return null;
  // A version 2 save always carries its clock; only a legacy version 1 may be
  // upgraded with the default one, so a v2 record without it is corrupt.
  if (version === 2 && !raw.clock) return null;
  if (typeof raw.seed !== "string" || raw.seed.length === 0) return null;
  if (!isPositive(raw.width) || !isPositive(raw.depth)) return null;
  if (!isFiniteNumber(raw.startMinuteOfDay) || !isFiniteNumber(raw.totalMinutes)) return null;
  if (raw.totalMinutes < raw.startMinuteOfDay) return null;
  const replay = Math.max(0, Math.round(raw.totalMinutes) - clampMinute(raw.startMinuteOfDay));
  if (replay > MAX_REPLAY_DAYS * 1440) return null;
  if (raw.targetPopulation !== undefined && !isPositive(raw.targetPopulation)) return null;
  const save: SimulationSave = {
    version: 2,
    seed: raw.seed,
    width: raw.width as number,
    depth: raw.depth as number,
    startMinuteOfDay: clampMinute(raw.startMinuteOfDay as number),
    totalMinutes: Math.round(raw.totalMinutes as number),
    clock: readClock(raw.clock),
  };
  if (raw.stylePreset === "northern-song-bianjing") save.stylePreset = raw.stylePreset;
  if (typeof raw.targetPopulation === "number") save.targetPopulation = Math.round(raw.targetPopulation);
  return save;
}

/** A short stable key, so a test can compare two runs without diffing the city. */
export function saveSignature(save: SimulationSave): string {
  const anchor = save.clock.almanac.anchor;
  return [
    save.seed,
    save.width,
    save.depth,
    save.targetPopulation ?? "-",
    save.totalMinutes,
    save.clock.mode,
    save.clock.timeZone,
    `${anchor.year}-${anchor.month}-${anchor.day}`,
  ].join(":");
}

export interface RestoredSimulation {
  town: TownWorld;
  simulation: TownSimulation;
  replayedMinutes: number;
}

/**
 * Rebuild and replay a save. The caller owns disposal of the returned simulation.
 */
export function restoreSimulationSave(save: SimulationSave): RestoredSimulation {
  const town = generateTown({ config: saveConfig(save) });
  const simulation = initializeTownSimulation(town, {
    startMinuteOfDay: save.startMinuteOfDay,
    targetResidents: save.targetPopulation,
    clockSettings: save.clock,
  });
  const minutes = replayMinutes(save);
  for (let minute = 0; minute < minutes; minute++) simulation.engine.fastForward(1);
  return { town, simulation, replayedMinutes: minutes };
}

function readClock(value: unknown): ClockSettings {
  if (!value || typeof value !== "object") return DEFAULT_CLOCK_SETTINGS;
  return normalizeClock(value as ClockSettings);
}

function normalizeClock(value: ClockSettings): ClockSettings {
  const settings = DEFAULT_CLOCK_SETTINGS;
  const mode = value.mode === "realtime" ? "realtime" : "historical";
  const timeZone = value.timeZone === "local" ? "local" : "bianjing";
  const anchor = value.almanac?.anchor;
  const offset = value.almanac?.utcOffsetMinutes;
  return {
    mode,
    timeZone,
    almanac: {
      anchor:
        anchor && isPositive(anchor.year) && isPositive(anchor.month) && isPositive(anchor.day)
          ? { year: Math.floor(anchor.year), month: Math.floor(anchor.month), day: Math.floor(anchor.day) }
          : settings.almanac.anchor,
      utcOffsetMinutes: isFiniteNumber(offset) ? offset : settings.almanac.utcOffsetMinutes,
    },
  };
}

function clampMinute(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1440, Math.max(0, Math.round(value)));
}

function isPositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
