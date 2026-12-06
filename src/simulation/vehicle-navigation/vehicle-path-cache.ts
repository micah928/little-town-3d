import type { VehiclePath } from "./vehicle-pathfinder";

export interface VehiclePathCacheStats {
  requests: number;
  hits: number;
  misses: number;
  computed: number;
  averageComputeMs: number;
}

export function emptyVehicleCacheStats(): VehiclePathCacheStats {
  return { requests: 0, hits: 0, misses: 0, computed: 0, averageComputeMs: 0 };
}

/** The dimensions that can turn a legal route into an illegal one. */
export function vehicleCacheKey(input: {
  networkVersion: string;
  type: string;
  width: number;
  length: number;
  fromNodeId: string;
  toNodeId: string;
}): string {
  return [
    input.networkVersion,
    input.type,
    input.width.toFixed(2),
    input.length.toFixed(2),
    input.fromNodeId,
    input.toNodeId,
  ].join("|");
}

function clonePath(path: VehiclePath): VehiclePath {
  return {
    nodeIds: [...path.nodeIds],
    edgeIds: [...path.edgeIds],
    points: path.points.map((point) => ({ ...point })),
    distance: path.distance,
    cost: path.cost,
  };
}

export class VehiclePathCache {
  private readonly store = new Map<string, VehiclePath>();
  private stats: VehiclePathCacheStats = emptyVehicleCacheStats();

  get(key: string): VehiclePath | null {
    this.stats.requests += 1;
    const hit = this.store.get(key);
    if (!hit) {
      this.stats.misses += 1;
      return null;
    }
    this.stats.hits += 1;
    return clonePath(hit);
  }

  set(key: string, path: VehiclePath): void {
    if (this.store.has(key)) return;
    this.store.set(key, clonePath(path));
  }

  recordCompute(ms: number): void {
    const previous = this.stats.averageComputeMs * this.stats.computed;
    this.stats.computed += 1;
    this.stats.averageComputeMs = (previous + ms) / this.stats.computed;
  }

  get size(): number {
    return this.store.size;
  }

  getStats(): VehiclePathCacheStats {
    return { ...this.stats };
  }

  hitRate(): number {
    if (this.stats.requests === 0) return 0;
    return this.stats.hits / this.stats.requests;
  }

  clear(): void {
    this.store.clear();
    this.stats = emptyVehicleCacheStats();
  }
}
