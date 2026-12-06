import type { FreightCargo } from "../logistics/logistics-types";

/** Minutes a gang needs to put `quantity` units aboard. */
export function loadingMinutes(quantity: number, crew: number, kind: string): number {
  const perUnit = kind === "bulk" ? 0.35 : 0.6;
  const hands = Math.max(1, crew);
  return Math.max(0.5, Math.round((quantity * perUnit) / hands * 10) / 10);
}

export interface LoadingJob {
  cargoId: string;
  facilityId: string;
  quantity: number;
  elapsedMinutes: number;
  requiredMinutes: number;
  done: boolean;
}

export function startLoading(cargo: FreightCargo, facilityId: string, crew: number, kind: string): LoadingJob {
  return {
    cargoId: cargo.id,
    facilityId,
    quantity: cargo.quantity,
    elapsedMinutes: 0,
    requiredMinutes: loadingMinutes(cargo.quantity, crew, kind),
    done: false,
  };
}

export function advanceLoading(job: LoadingJob, minutes: number): LoadingJob {
  const elapsedMinutes = Math.min(job.requiredMinutes, job.elapsedMinutes + Math.max(0, minutes));
  return { ...job, elapsedMinutes, done: elapsedMinutes >= job.requiredMinutes - 1e-9 };
}

export function loadingProgress(job: LoadingJob): number {
  return job.requiredMinutes <= 0 ? 1 : Math.min(1, job.elapsedMinutes / job.requiredMinutes);
}
