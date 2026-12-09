import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { governorStep, readGovernorOptions, type GovernorState } from "./quality-governor";
import { qualityAdaptive, qualityTier, setQualityTier } from "./quality-runtime";

/**
 * Decision window in seconds, not frames: a machine at 15 fps must not need four
 * times as long to notice it is slow — that is precisely when the drop matters.
 */
const WINDOW_SECONDS = 2;
/** A hitched frame must not dominate the average. */
const SAMPLE_CAP_MS = 250;
/**
 * The first windows are shader compilation, texture uploads and the first frame
 * spike: they say nothing about steady state, and reacting to them would drop
 * every machine to low on load.
 */
const WARMUP_WINDOWS = 2;

const OPTIONS =
  typeof window === "undefined" ? undefined : readGovernorOptions(window.location.search);
const ADAPTIVE = typeof window === "undefined" ? false : qualityAdaptive();

/**
 * Watches the frame clock and moves the quality tier between high and low. The
 * decision itself is `governorStep`; this component only collects samples, so the
 * hysteresis stays unit-testable and the render path stays dumb.
 */
export function QualityGovernor() {
  const samples = useRef<number[]>([]);
  const elapsed = useRef(0);
  const windows = useRef(0);
  const state = useRef<GovernorState>({ tier: qualityTier(), streak: 0 });

  useEffect(() => {
    (window as unknown as { __ltQuality?: unknown }).__ltQuality = {
      tier: qualityTier(),
      avgMs: null,
      streak: 0,
      adaptive: ADAPTIVE,
    };
  }, []);

  useFrame((_state, delta) => {
    if (!ADAPTIVE) return;
    const ms = Math.min(delta * 1000, SAMPLE_CAP_MS);
    samples.current.push(ms);
    elapsed.current += delta;
    if (elapsed.current < WINDOW_SECONDS) return;
    elapsed.current = 0;
    let total = 0;
    for (const sample of samples.current) total += sample;
    const average = total / samples.current.length;
    samples.current.length = 0;
    windows.current += 1;
    if (windows.current <= WARMUP_WINDOWS) return;

    const next = governorStep(state.current, average, OPTIONS);
    state.current = next;
    setQualityTier(next.tier);
    (window as unknown as { __ltQuality?: unknown }).__ltQuality = {
      tier: next.tier,
      avgMs: Number(average.toFixed(1)),
      streak: next.streak,
      adaptive: true,
    };
  });

  return null;
}