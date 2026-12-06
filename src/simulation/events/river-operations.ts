/**
 * One policy for the whole river: ice first, then a festival closure, then
 * the ordinary night reduction. Boats keep their berths; only new departures
 * are refused or thinned, so a closing waterway never makes hulls disappear.
 */
import type { FestivalPresentationState } from "./festival-presentation";

export type RiverOperationsLevel = "normal" | "reduced" | "lantern-zone" | "race-course" | "ice";

export interface RiverOperationsPolicy {
  level: RiverOperationsLevel;
  /** 0 closes the water, 1 leaves the ordinary service untouched. */
  serviceFactor: number;
  /** True only when ordinary traffic may not depart at all. */
  closed: boolean;
  reason: string;
  festivalId?: string;
}

/** The boat dispatcher has always treated this as the ice limit. */
export const RIVER_ICE_CLOSED_COVERAGE = 0.72;
export const RIVER_NIGHT_START_MINUTE = 22 * 60;
export const RIVER_NIGHT_END_MINUTE = 5 * 60;
export const RIVER_NIGHT_SERVICE_FACTOR = 0.45;

const NORMAL: RiverOperationsPolicy = {
  level: "normal",
  serviceFactor: 1,
  closed: false,
  reason: "常行",
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, value));
}

function isNight(minuteOfDay: number): boolean {
  if (!Number.isFinite(minuteOfDay)) return false;
  return minuteOfDay >= RIVER_NIGHT_START_MINUTE || minuteOfDay < RIVER_NIGHT_END_MINUTE;
}

/**
 * Resolve the river state for this minute. Active observance profiles are
 * ranked by their own declarations rather than by festival names, so a future
 * water festival only has to set `policy` / `closedWater` in its profile.
 */
export function riverOperationsPolicy(
  states: readonly FestivalPresentationState[],
  iceCoverage: number,
  minuteOfDay = -1,
): RiverOperationsPolicy {
  if (clamp01(iceCoverage) > RIVER_ICE_CLOSED_COVERAGE) {
    return { level: "ice", serviceFactor: 0, closed: true, reason: "河冰封航" };
  }

  const active = states.filter((state) => state.phase === "active");
  const race = active.find(
    (state) => state.profile.river.policy === "race-course" && state.profile.river.closedWater,
  );
  if (race) {
    return {
      level: "race-course",
      serviceFactor: clamp01(race.profile.river.nightServiceFactor),
      closed: true,
      reason: race.name + "赛段封航",
      festivalId: race.festivalId,
    };
  }

  const lantern = active.find((state) => state.profile.river.policy === "lantern-zone");
  if (lantern) {
    return {
      level: "lantern-zone",
      serviceFactor: clamp01(lantern.profile.river.nightServiceFactor),
      closed: false,
      reason: lantern.name + "河灯区减班",
      festivalId: lantern.festivalId,
    };
  }

  const reduced = active
    .filter((state) => state.profile.river.policy === "reduced" || state.profile.river.nightServiceFactor < 1)
    .sort((a, b) => a.profile.river.nightServiceFactor - b.profile.river.nightServiceFactor)[0];
  if (reduced) {
    return {
      level: "reduced",
      serviceFactor: clamp01(reduced.profile.river.nightServiceFactor),
      closed: false,
      reason: reduced.name + "减班",
      festivalId: reduced.festivalId,
    };
  }

  if (isNight(minuteOfDay)) {
    return {
      level: "reduced",
      serviceFactor: RIVER_NIGHT_SERVICE_FACTOR,
      closed: false,
      reason: "夜间减班",
    };
  }

  return NORMAL;
}
