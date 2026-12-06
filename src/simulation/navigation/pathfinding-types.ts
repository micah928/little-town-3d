import type { WorldPoint3 } from "../../world/coordinates";
import type { WalkEdgeKind } from "../../world/navigation/navigation-types";

export type NavigationState =
  | "idle"
  | "requested"
  | "planning"
  | "moving"
  | "arrived"
  | "blocked"
  | "cancelled";

export interface NavigationPath {
  id: string;
  residentId: string;
  startLocationId: string;
  targetLocationId: string;
  nodeIds: string[];
  edgeIds: string[];
  points: WorldPoint3[];
  totalDistance: number;
  estimatedTravelSeconds: number;
}

/** Extra cost per walk kind; 1 walks the edge at its geometric length. */
export interface PathCostProfile {
  perKind: Record<WalkEdgeKind, number>;
}

export const DEFAULT_COST_PROFILE: PathCostProfile = {
  perKind: {
    street: 1,
    alley: 1.15,
    riverside: 1.05,
    bridge: 1.1,
    plaza: 1,
    courtyard: 1.25,
    "entrance-connector": 1.3,
    "dock-connector": 1.2,
  },
};

export type PathFailureReason =
  | "unknown-start"
  | "unknown-target"
  | "no-path"
  | "unreachable";

export interface PathSuccess {
  ok: true;
  nodeIds: string[];
  edgeIds: string[];
  points: WorldPoint3[];
  totalDistance: number;
  cost: number;
}

export interface PathFailure {
  ok: false;
  reason: PathFailureReason;
  startNodeId: string;
  endNodeId: string;
  visitedNodes: number;
}

export type PathResult = PathSuccess | PathFailure;

export interface PathCacheStats {
  requests: number;
  hits: number;
  misses: number;
  computed: number;
  averageComputeMs: number;
}

export function emptyCacheStats(): PathCacheStats {
  return { requests: 0, hits: 0, misses: 0, computed: 0, averageComputeMs: 0 };
}

export function cacheHitRate(stats: PathCacheStats): number {
  return stats.requests === 0 ? 0 : stats.hits / stats.requests;
}
