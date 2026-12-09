import { Color } from "three";
import { daylightFactor } from "./day-night";

/** Snow keeps a cold sheen after dark; without it a blanket reads as grey stone. */
export const SNOW_SHEEN = new Color("#93aecb");

/**
 * Emissive strength for a snow overlay. Snow materials are lit-only, so at night
 * they lose the blanket completely: the frame keeps the flakes but drops the
 * accumulation, which reads as a bug. The lift is night-weighted and follows the
 * snow level, so a summer roof never glows.
 */
/** `?sheen=0` drops the lift for low-end profiles and side-by-side captures. */
const SHEEN_ENABLED =
  typeof window === "undefined" || new URLSearchParams(window.location.search).get("sheen") !== "0";

export function snowSheenIntensity(minuteOfDay: number, level: number): number {
  if (!SHEEN_ENABLED) return 0;
  const night = 1 - daylightFactor(minuteOfDay);
  return level * (0.03 + 0.32 * night);
}