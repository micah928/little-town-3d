import { advanceLoading, type LoadingJob } from "./loading-system";

/** Unloading uses the same gang maths, with a harbour surcharge. */
export function unloadingMinutes(quantity: number, crew: number, kind: string): number {
  const perUnit = kind === "bulk" ? 0.35 : 0.6;
  const hands = Math.max(1, crew);
  return Math.max(0.5, Math.round(((quantity * perUnit) / hands) * 1.15 * 10) / 10);
}

export type UnloadingJob = LoadingJob;

export function startUnloading(cargoId: string, facilityId: string, quantity: number, crew: number, kind: string): UnloadingJob {
  return {
    cargoId,
    facilityId,
    quantity,
    elapsedMinutes: 0,
    requiredMinutes: unloadingMinutes(quantity, crew, kind),
    done: false,
  };
}

export function advanceUnloading(job: UnloadingJob, minutes: number): UnloadingJob {
  return advanceLoading(job, minutes);
}
