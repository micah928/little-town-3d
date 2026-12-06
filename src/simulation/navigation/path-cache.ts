import { emptyCacheStats, type PathCacheStats, type PathSuccess } from "./pathfinding-types";

export interface PathCacheKey {
  networkVersion: string;
  startNodeId: string;
  endNodeId: string;
}

export function cacheKey(key: PathCacheKey): string {
  return `${key.networkVersion}|${key.startNodeId}|${key.endNodeId}`;
}

/**
 * Paths are stored once and handed out as copies, so a caller can trim or mark
 * a route without mutating what the next resident receives.
 */
export class PathCache {
  private readonly entries = new Map<string, PathSuccess>();
  private stats: PathCacheStats = emptyCacheStats();

  get(key: PathCacheKey): PathSuccess | null {
    this.stats.requests += 1;
    const hit = this.entries.get(cacheKey(key));
    if (!hit) {
      this.stats.misses += 1;
      return null;
    }
    this.stats.hits += 1;
    return clonePath(hit);
  }

  set(key: PathCacheKey, value: PathSuccess): void {
    this.entries.set(cacheKey(key), clonePath(value));
  }

  recordCompute(durationMs: number): void {
    this.stats.computed += 1;
    const total = this.stats.averageComputeMs * (this.stats.computed - 1) + durationMs;
    this.stats.averageComputeMs = total / this.stats.computed;
  }

  getStats(): PathCacheStats {
    return { ...this.stats };
  }

  get size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
    this.stats = emptyCacheStats();
  }
}

export function clonePath(path: PathSuccess): PathSuccess {
  return {
    ok: true,
    nodeIds: [...path.nodeIds],
    edgeIds: [...path.edgeIds],
    points: path.points.map((point) => ({ ...point })),
    totalDistance: path.totalDistance,
    cost: path.cost,
  };
}
