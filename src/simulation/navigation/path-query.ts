import type { WalkGraph } from "../../world/navigation/walk-network";
import { astar, type AstarOptions } from "./astar";
import { PathCache, type PathCacheKey } from "./path-cache";
import type { PathCacheStats, PathResult } from "./pathfinding-types";

export interface PathQuery {
  find(startNodeId: string, endNodeId: string): PathResult;
  getStats(): PathCacheStats;
  getCacheSize(): number;
  clear(): void;
}

/** Cached A* front end: identical requests reuse a stored copy of the route. */
export function createPathQuery(graph: WalkGraph, options: AstarOptions = {}): PathQuery {
  const cache = new PathCache();
  const version = graph.network.version;

  return {
    find(startNodeId, endNodeId) {
      const key: PathCacheKey = { networkVersion: version, startNodeId, endNodeId };
      const cached = cache.get(key);
      if (cached) return cached;
      const started = performance.now();
      const result = astar(graph, startNodeId, endNodeId, options);
      cache.recordCompute(performance.now() - started);
      if (result.ok) cache.set(key, result);
      return result;
    },
    getStats: () => cache.getStats(),
    getCacheSize: () => cache.size,
    clear: () => cache.clear(),
  };
}
