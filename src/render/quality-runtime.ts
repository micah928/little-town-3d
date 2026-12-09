import { useSyncExternalStore } from "react";
import { QUALITY, type Quality } from "./quality";

/**
 * The render pipeline is configured from the URL once, at module load. Quality is
 * the one setting that has to change while the app runs, so it lives here as a
 * tiny store: static defaults stay in `quality.ts`, live tier lives here.
 */
const search = typeof window === "undefined" ? "" : window.location.search;
const params = new URLSearchParams(search);

const PINNED = params.has("quality");
const ADAPTIVE = params.get("adaptive") !== "0";

let tier: Quality = QUALITY;
const listeners = new Set<() => void>();

export function qualityTier(): Quality {
  return tier;
}

/** `?quality=high|low` pins a tier, which disables adaptation entirely. */
export function qualityIsPinned(): boolean {
  return PINNED;
}

export function qualityAdaptive(): boolean {
  return ADAPTIVE && !PINNED;
}

export function setQualityTier(next: Quality): void {
  if (next === tier) return;
  tier = next;
  for (const listener of listeners) listener();
}

export function subscribeQuality(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Subscribe a component to the live tier; re-renders only on a switch. */
export function useQualityTier(): Quality {
  return useSyncExternalStore(subscribeQuality, qualityTier, qualityTier);
}