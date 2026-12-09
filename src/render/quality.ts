/**
 * One explicit quality profile instead of asking users to hand-edit URL flags.
 * Everything here is read once at load: the profile decides defaults, and any
 * explicit `?post= ?bloomRes= ?reflect= ?foam=` still wins over it.
 */
export type Quality = "low" | "medium" | "high";

const QUALITY_ALIASES: Record<string, Quality> = {
  low: "low",
  "0": "low",
  medium: "medium",
  mid: "medium",
  "1": "medium",
  high: "high",
  "2": "high",
};

/** `?quality=low|medium|high`, defaulting to high (today’s accepted look). */
export function readQuality(search: string = window.location.search): Quality {
  const raw = new URLSearchParams(search).get("quality");
  if (!raw) return "high";
  return QUALITY_ALIASES[raw.toLowerCase()] ?? "high";
}

export const QUALITY: Quality = typeof window === "undefined" ? "high" : readQuality();

/** Bloom mip-chain resolution: the cheapest big win on weak fill rate. */
export function defaultBloomScale(quality: Quality = QUALITY): number {
  return quality === "low" ? 0.35 : 0.5;
}

/** Planar reflections are a second scene pass: first thing to drop on low. */
export function defaultPlanarReflection(quality: Quality = QUALITY): boolean {
  return quality !== "low";
}

/** Foam is 65k points plus a compute pass: readable at low? no. */
export function defaultFoam(quality: Quality = QUALITY): boolean {
  return quality !== "low";
}

/** MSAA samples on the composer target. */
export function defaultMsaa(quality: Quality = QUALITY): number {
  return quality === "low" ? 2 : 4;
}