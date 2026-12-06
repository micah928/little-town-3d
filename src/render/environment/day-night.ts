import { MINUTES_PER_HOUR } from "../../simulation/calendar/calendar-types";

export type DayPhase = "night" | "dawn" | "day" | "dusk";

const DAWN_START = 5 * MINUTES_PER_HOUR + 30;
const DAWN_END = 7 * MINUTES_PER_HOUR;
const DUSK_START = 18 * MINUTES_PER_HOUR + 30;
const DUSK_END = 20 * MINUTES_PER_HOUR;

/** Night sky over Bianjing: ink blue, never black, so the lanterns read warm. */
export const NIGHT_SKY = "#1b2733";
export const NIGHT_SUN = "#8fa8cc";
export const DUSK_SUN = "#ffb178";

export function dayPhase(minuteOfDay: number): DayPhase {
  const minute = wrap(minuteOfDay);
  if (minute < DAWN_START) return "night";
  if (minute < DAWN_END) return "dawn";
  if (minute < DUSK_START) return "day";
  if (minute < DUSK_END) return "dusk";
  return "night";
}

/** 0 at astronomical dark, 1 at full daylight, smooth across both ramps. */
export function daylightFactor(minuteOfDay: number): number {
  const minute = wrap(minuteOfDay);
  if (minute <= DAWN_START || minute >= DUSK_END) return 0;
  if (minute < DAWN_END) return smooth((minute - DAWN_START) / (DAWN_END - DAWN_START));
  if (minute <= DUSK_START) return 1;
  return 1 - smooth((minute - DUSK_START) / (DUSK_END - DUSK_START));
}

/** 1 at the two golden hours, 0 at noon and midnight. */
export function warmthFactor(minuteOfDay: number): number {
  const minute = wrap(minuteOfDay);
  if (minute <= DAWN_START || minute >= DUSK_END) return 0;
  if (minute < DAWN_END) return 1 - Math.abs((minute - DAWN_START) / (DAWN_END - DAWN_START) - 0.35) * 1.3;
  if (minute > DUSK_START) return 1 - Math.abs((minute - DUSK_START) / (DUSK_END - DUSK_START) - 0.35) * 1.3;
  return 0;
}

function smooth(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function wrap(minuteOfDay: number): number {
  if (!Number.isFinite(minuteOfDay)) return 12 * MINUTES_PER_HOUR;
  return ((minuteOfDay % 1440) + 1440) % 1440;
}
