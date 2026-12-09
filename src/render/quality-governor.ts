import type { Quality } from "./quality";

export type GovernorState = { readonly tier: Quality; readonly streak: number };

export type GovernorOptions = {
  /** Average frame time that counts as "too slow" (default 34 ms ≈ 29 fps). */
  readonly downMs: number;
  /** Average frame time that counts as "comfortable" (default 21 ms ≈ 48 fps). */
  readonly upMs: number;
  /** Consecutive slow windows before dropping a tier. */
  readonly downs: number;
  /** Consecutive fast windows before climbing back up. */
  readonly ups: number;
};

/**
 * Dropping is fast and climbing is slow on purpose: a machine that cannot hold
 * 30 fps should stop trying within a couple of seconds, while a brief idle patch
 * must not flip the whole pipeline back and forth every window.
 */
export const DEFAULT_GOVERNOR: GovernorOptions = { downMs: 34, upMs: 21, downs: 2, ups: 6 };

/**
 * One window of samples in, one discrete decision out. Pure so the hysteresis can
 * be tested without a GPU: no frame timings, no React, no three.
 */
export function governorStep(
  state: GovernorState,
  averageMs: number,
  options: GovernorOptions = DEFAULT_GOVERNOR
): GovernorState {
  if (state.tier === "high") {
    if (averageMs <= options.downMs) return { tier: "high", streak: 0 };
    const streak = state.streak + 1;
    return streak >= options.downs ? { tier: "low", streak: 0 } : { tier: "high", streak };
  }
  if (averageMs >= options.upMs) return { tier: "low", streak: 0 };
  const streak = state.streak + 1;
  return streak >= options.ups ? { tier: "high", streak: 0 } : { tier: "low", streak };
}

/**
 * `?adaptiveFps=<fps>` moves the thresholds to that target, which is how the
 * governor is exercised on a machine that is either always fast or always slow.
 */
export function readGovernorOptions(search: string): GovernorOptions {
  const raw = new URLSearchParams(search).get("adaptiveFps");
  const fps = raw === null ? Number.NaN : Number(raw);
  if (!Number.isFinite(fps) || fps <= 0) return DEFAULT_GOVERNOR;
  const frameMs = 1000 / fps;
  return { ...DEFAULT_GOVERNOR, downMs: frameMs * 0.9, upMs: frameMs * 0.55 };
}