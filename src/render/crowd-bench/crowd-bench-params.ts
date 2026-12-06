import type { CrowdBenchMode } from "./crowd-bench-state";

export interface CrowdBenchParams {
  mode: CrowdBenchMode;
  count: number;
  /** Camera distance from the crowd centre, so a close-up can be framed too. */
  dist: number;
}

export const CROWD_BENCH_MODES: readonly CrowdBenchMode[] = ["parts", "gpu", "impostor"];

/** ?bench=crowd&mode=gpu&count=1000 — absent bench param means the town runs. */
export function readCrowdBenchParams(search: string): CrowdBenchParams | null {
  const query = new URLSearchParams(search);
  if (query.get("bench") !== "crowd") return null;
  const rawMode = query.get("mode");
  const mode = CROWD_BENCH_MODES.includes(rawMode as CrowdBenchMode) ? (rawMode as CrowdBenchMode) : "gpu";
  const rawCount = Number(query.get("count") ?? 1000);
  const count = Number.isFinite(rawCount) ? Math.max(1, Math.min(4000, Math.floor(rawCount))) : 1000;
  const rawDist = Number(query.get("dist") ?? 132);
  const dist = Number.isFinite(rawDist) ? Math.max(6, Math.min(400, rawDist)) : 132;
  return { mode, count, dist };
}
