/** Camera distance at which one pedestrian drops to the next level of detail. */
export type PedestrianLod = 0 | 1 | 2 | 3;

/** Returned instead of a level when the resident is too far away to draw at all. */
export const PEDESTRIAN_HIDDEN_LOD = -1;

export type PedestrianLodResult = PedestrianLod | typeof PEDESTRIAN_HIDDEN_LOD;

export interface PedestrianLodBands {
  /** L0: full nine-part rig with per-part pose. */
  near: number;
  /** L1: same rig, fewer parts. */
  mid: number;
  /** L2: one merged silhouette mesh. */
  far: number;
  /** L3: two-triangle impostor cards; past this the resident is not drawn. */
  max: number;
}

export const DEFAULT_PEDESTRIAN_LOD_BANDS: PedestrianLodBands = {
  near: 45,
  mid: 110,
  far: 260,
  max: 420,
};

export const PEDESTRIAN_LOD_LABELS: Record<PedestrianLod, string> = {
  0: "近景",
  1: "中近景",
  2: "中景",
  3: "远景",
};

/**
 * L0 and L1 share the nine-part rig, so they cost the same draw calls but can
 * drop parts; L2 and L3 are separate batches with their own budgets. A band
 * boundary is inclusive of the nearer level.
 */
export function lodForDistance(
  distance: number,
  bands: PedestrianLodBands = DEFAULT_PEDESTRIAN_LOD_BANDS
): PedestrianLodResult {
  if (!Number.isFinite(distance) || distance < 0) return PEDESTRIAN_HIDDEN_LOD;
  if (distance <= bands.near) return 0;
  if (distance <= bands.mid) return 1;
  if (distance <= bands.far) return 2;
  if (distance <= bands.max) return 3;
  return PEDESTRIAN_HIDDEN_LOD;
}

export interface PedestrianLodCounts {
  l0: number;
  l1: number;
  l2: number;
  l3: number;
  hidden: number;
  total: number;
}

export function countLods(levels: Uint8Array, total = levels.length): PedestrianLodCounts {
  const counts: PedestrianLodCounts = { l0: 0, l1: 0, l2: 0, l3: 0, hidden: 0, total };
  const limit = Math.min(total, levels.length);
  for (let i = 0; i < limit; i++) {
    const level = levels[i];
    if (level === 0) counts.l0 += 1;
    else if (level === 1) counts.l1 += 1;
    else if (level === 2) counts.l2 += 1;
    else if (level === 3) counts.l3 += 1;
    else counts.hidden += 1;
  }
  return counts;
}
