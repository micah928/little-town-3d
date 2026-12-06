import type { WorldPoint3 } from "../../world/coordinates";

export interface GridEntry {
  residentId: string;
  position: WorldPoint3;
  /** Facing in radians, when the writer knows it; lets avoidance tell head-on from following. */
  heading?: number;
}

const CELL_INDEX_LIMIT = 512;
const CELL_INDEX_SPAN = 8192;
const CELL_INDEX_BIAS = 4096;

/**
 * Uniform grid over the walkable area. Cells live in a numeric map keyed by a
 * packed integer, so a neighbour query allocates nothing beyond the values it
 * returns; the hot path walks entries through forEachNeighbour.
 */
export class PedestrianSpatialGrid {
  private readonly cells = new Map<number, GridEntry[]>();
  private readonly cellSize: number;
  private readonly range: number;

  constructor(cellSize = 8, range = CELL_INDEX_LIMIT) {
    this.cellSize = cellSize;
    this.range = range;
  }

  get size(): number {
    return this.cells.size;
  }

  clear(): void {
    this.cells.clear();
  }

  insert(entry: GridEntry): void {
    const key = this.keyOf(entry.position.x, entry.position.z);
    const bucket = this.cells.get(key);
    if (bucket) bucket.push(entry);
    else this.cells.set(key, [entry]);
  }

  /** Every resident within radius metres, in deterministic id order. */
  neighbours(position: WorldPoint3, radius: number): GridEntry[] {
    const found: GridEntry[] = [];
    this.forEachNeighbour(position, radius, (entry) => found.push(entry));
    return found.sort((a, b) => a.residentId.localeCompare(b.residentId));
  }

  /** Allocation-free scan of the same set neighbours() returns. */
  forEachNeighbour(position: WorldPoint3, radius: number, visit: (entry: GridEntry) => void): void {
    const cellsToScan = Math.max(1, Math.ceil(radius / this.cellSize));
    const cx = Math.floor(position.x / this.cellSize);
    const cz = Math.floor(position.z / this.cellSize);
    const radiusSquared = radius * radius;
    for (let ix = cx - cellsToScan; ix <= cx + cellsToScan; ix++) {
      for (let iz = cz - cellsToScan; iz <= cz + cellsToScan; iz++) {
        const bucket = this.cells.get(this.pack(ix, iz));
        if (!bucket) continue;
        for (const entry of bucket) {
          const dx = entry.position.x - position.x;
          const dz = entry.position.z - position.z;
          if (dx * dx + dz * dz <= radiusSquared) visit(entry);
        }
      }
    }
  }

  countNeighbours(position: WorldPoint3, radius: number, excludeResidentId?: string): number {
    const cellsToScan = Math.max(1, Math.ceil(radius / this.cellSize));
    const cx = Math.floor(position.x / this.cellSize);
    const cz = Math.floor(position.z / this.cellSize);
    const radiusSquared = radius * radius;
    let count = 0;
    for (let ix = cx - cellsToScan; ix <= cx + cellsToScan; ix++) {
      for (let iz = cz - cellsToScan; iz <= cz + cellsToScan; iz++) {
        const bucket = this.cells.get(this.pack(ix, iz));
        if (!bucket) continue;
        for (const entry of bucket) {
          if (excludeResidentId !== undefined && entry.residentId === excludeResidentId) continue;
          const dx = entry.position.x - position.x;
          const dz = entry.position.z - position.z;
          if (dx * dx + dz * dz <= radiusSquared) count += 1;
        }
      }
    }
    return count;
  }

  private keyOf(x: number, z: number): number {
    return this.pack(Math.floor(x / this.cellSize), Math.floor(z / this.cellSize));
  }

  private pack(ix: number, iz: number): number {
    const cx = Math.max(-this.range, Math.min(this.range, ix));
    const cz = Math.max(-this.range, Math.min(this.range, iz));
    return (cx + CELL_INDEX_BIAS) * CELL_INDEX_SPAN + (cz + CELL_INDEX_BIAS);
  }
}
