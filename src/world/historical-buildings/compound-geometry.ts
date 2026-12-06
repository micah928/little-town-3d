import type { CompoundPart, CompoundPartRole } from "../types/compound-massing";

/**
 * Yard geometry shared by the world layer (which plans the compound) and the
 * navigation layer (which turns the plan into walk nodes). Keeping one copy here
 * is what stops the two from drifting: a door the world layer places is exactly
 * the door the walk graph wires.
 */

/** Walkable rooms that deserve a door onto the yard. */
export const DOOR_ROLES: ReadonlySet<CompoundPartRole> = new Set([
  "main-hall",
  "wing",
  "side-hall",
  "servant-room",
  "kitchen",
  "storehouse",
  "stable",
  "study",
  "library",
  "lecture-hall",
  "classroom",
  "office",
  "waiting-hall",
  "sutra-hall",
  "monk-cell",
  "dormitory",
]);
/** A passage you walk through and paving you walk on: neither blocks a path. */
export const OPEN_ROLES: ReadonlySet<CompoundPartRole> = new Set(["court", "gate", "yimen", "stable-yard"]);

/** A door stands this far in front of the facade it opens through. */
export const DOOR_OFFSET = 0.7;
/** The yard hub stands this far in front of the main hall, so the spine has room to branch. */
export const HUB_OFFSET = 2.0;
/** The spine keeps this far clear of the screen wall it slips past. */
export const BEND_CLEARANCE = 1.2;
/** Plinths and eaves reach past the wall line: a path inside this padding is inside the mass. */
export const MASS_MARGIN = 0.35;
export const SPINE_WIDTH = 3.0;
export const DOOR_WIDTH = 2.2;
/** How far the hub may creep toward the gate when the hall is deep and the yard shallow. */
export const HUB_STEPS = 6;
export const HUB_STEP = 0.35;
/** Spurs are searched on this grid: fine enough for a 1.8 m side yard, cheap enough for a city of compounds. */
const GRID_STEP = 0.2;
/** How many cells a door or the hub may slide to find free ground. */
const SNAP_CELLS = 4;

export type P = { x: number; z: number };

/** Halls that close an axis: the spine ends in front of the rear-most one. */
const ANCHOR_ROLES: ReadonlySet<CompoundPartRole> = new Set(["main-hall", "lecture-hall", "sutra-hall"]);

/** Anything that occupies ground: a part, or a structure that is not a part, such as the pagoda. */
export type Blocker = { x: number; z: number; width: number; depth: number };

export function insidePart(p: P, part: Blocker, margin = MASS_MARGIN): boolean {
  return Math.abs(p.x - part.x) <= part.width / 2 + margin && Math.abs(p.z - part.z) <= part.depth / 2 + margin;
}

/** Liang-Barsky: does segment a->b enter the part's expanded rectangle? */
export function segmentHitsPart(a: P, b: P, part: Blocker, margin = MASS_MARGIN): boolean {
  if (insidePart(a, part, margin) || insidePart(b, part, margin)) return true;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let t0 = 0;
  let t1 = 1;
  const clip = (origin: number, delta: number, low: number, high: number): boolean => {
    if (Math.abs(delta) < 1e-9) return origin >= low && origin <= high;
    let enter = (low - origin) / delta;
    let leave = (high - origin) / delta;
    if (enter > leave) [enter, leave] = [leave, enter];
    t0 = Math.max(t0, enter);
    t1 = Math.min(t1, leave);
    return t0 <= t1;
  };
  const minX = part.x - part.width / 2 - margin;
  const maxX = part.x + part.width / 2 + margin;
  const minZ = part.z - part.depth / 2 - margin;
  const maxZ = part.z + part.depth / 2 + margin;
  return clip(a.x, dx, minX, maxX) && clip(a.z, dz, minZ, maxZ) && t0 <= 1 && t1 >= 0;
}

export function legIsClear(a: P, b: P, blockers: readonly Blocker[]): boolean {
  return blockers.every((part) => !segmentHitsPart(a, b, part));
}

/**
 * Doors face the yard. A hall opens through its +z facade (or -z for a room in a
 * back band), a wing opens sideways into the side yard, and a room that lines a
 * cross court opens through its side wall -- the same rule the renderer uses to
 * decide whether the ridge runs along x or along z.
 */
export function doorPoint(part: CompoundPart): P {
  const sideways = part.doorSide === "x" || (part.doorSide === undefined && part.role === "wing");
  if (sideways) {
    const side = part.x >= 0 ? 1 : -1;
    return { x: part.x - side * (part.width / 2 + DOOR_OFFSET), z: part.z };
  }
  return { x: part.x, z: part.z + (part.facing ?? 1) * (part.depth / 2 + DOOR_OFFSET) };
}

export interface CompoundRoutePlan {
  /** Gate centre and the yard hub the spine ends at. */
  gate: P;
  hub: P;
  /** Gate-to-hub polyline, including both ends. */
  spine: P[];
  doors: Array<{ partIndex: number; role: CompoundPartRole; point: P; route: P[] }>;
  blockedRoles: CompoundPartRole[];
}

interface YardGrid {
  originX: number;
  originZ: number;
  nx: number;
  nz: number;
  blocked: Uint8Array;
}

function buildGrid(yard: { width: number; depth: number }, blockers: readonly Blocker[]): YardGrid {
  const halfX = Math.max(0.4, yard.width / 2 - 0.1);
  const halfZ = Math.max(0.4, yard.depth / 2 - 0.1);
  const nx = Math.floor((halfX * 2) / GRID_STEP) + 1;
  const nz = Math.floor((halfZ * 2) / GRID_STEP) + 1;
  const originX = -halfX;
  const originZ = -halfZ;
  const blocked = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const point = { x: originX + ix * GRID_STEP, z: originZ + iz * GRID_STEP };
      if (blockers.some((part) => insidePart(point, part))) blocked[iz * nx + ix] = 1;
    }
  }
  return { originX, originZ, nx, nz, blocked };
}

function cellOf(grid: YardGrid, p: P): { ix: number; iz: number } {
  return {
    ix: Math.min(grid.nx - 1, Math.max(0, Math.round((p.x - grid.originX) / GRID_STEP))),
    iz: Math.min(grid.nz - 1, Math.max(0, Math.round((p.z - grid.originZ) / GRID_STEP))),
  };
}

/** Nearest free cell to a point, searched outwards ring by ring; -1 when the point is buried in mass. */
function freeCellNear(grid: YardGrid, p: P): number {
  const seed = cellOf(grid, p);
  for (let radius = 0; radius <= SNAP_CELLS; radius += 1) {
    let best = -1;
    let bestDistance = Infinity;
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
        const ix = seed.ix + dx;
        const iz = seed.iz + dz;
        if (ix < 0 || iz < 0 || ix >= grid.nx || iz >= grid.nz) continue;
        const index = iz * grid.nx + ix;
        if (grid.blocked[index]) continue;
        const distance = dx * dx + dz * dz;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

function cellCentre(grid: YardGrid, index: number): P {
  const ix = index % grid.nx;
  const iz = (index - ix) / grid.nx;
  return { x: grid.originX + ix * GRID_STEP, z: grid.originZ + iz * GRID_STEP };
}

/**
 * Breadth-first flood from the hub over free cells. One flood serves every door
 * in the compound, so a yard with fifteen rooms costs one search, not fifteen.
 * Diagonal steps may not squeeze between two masses that only touch at a corner.
 */
function floodFrom(grid: YardGrid, hub: P): Int32Array | null {
  const { nx, nz, blocked } = grid;
  const parent = new Int32Array(nx * nz).fill(-2);
  const start = freeCellNear(grid, hub);
  if (start < 0) return null;
  parent[start] = -1;
  const queue = [start];
  for (let head = 0; head < queue.length; head += 1) {
    const index = queue[head];
    const ix = index % nx;
    const iz = (index - ix) / nx;
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dz === 0) continue;
        const jx = ix + dx;
        const jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
        const next = jz * nx + jx;
        if (blocked[next] || parent[next] !== -2) continue;
        if (dx !== 0 && dz !== 0 && (blocked[iz * nx + jx] || blocked[jz * nx + ix])) continue;
        parent[next] = index;
        queue.push(next);
      }
    }
  }
  return parent;
}

/** Greedy line of sight: keep only the corners the masses actually force. */
function simplify(points: readonly P[], blockers: readonly Blocker[]): P[] {
  if (points.length <= 2) return [...points];
  const out: P[] = [points[0]];
  let index = 0;
  while (index < points.length - 1) {
    let next = points.length - 1;
    while (next > index + 1 && !legIsClear(points[index], points[next], blockers)) next -= 1;
    out.push(points[next]);
    index = next;
  }
  return out;
}

export interface YardRouteRequest {
  partIndex: number;
  role: CompoundPartRole;
  point: P;
}

/**
 * Routes the hub to every door across free ground. A door in a cross court is
 * reached down the side yard and around a wing, which no straight or single-bend
 * leg can express -- so the spurs are searched, not drawn.
 */
export function planYardRoutes(
  hub: P,
  requests: readonly YardRouteRequest[],
  yard: { width: number; depth: number },
  blockers: readonly Blocker[]
): Map<number, P[]> {
  const routes = new Map<number, P[]>();
  if (requests.length === 0) return routes;
  const grid = buildGrid(yard, blockers);
  const parent = floodFrom(grid, hub);
  if (!parent) return routes;

  for (const request of requests) {
    const goal = freeCellNear(grid, request.point);
    if (goal < 0 || parent[goal] === -2) continue;
    const cells: P[] = [];
    for (let index = goal; index >= 0; index = parent[index]) cells.push(cellCentre(grid, index));
    cells.reverse();
    const line = [hub, ...cells, request.point];
    const route: P[] = [];
    for (const point of simplify(line, blockers)) {
      const last = route[route.length - 1];
      if (last && Math.abs(last.x - point.x) < 0.02 && Math.abs(last.z - point.z) < 0.02) continue;
      route.push(point);
    }
    if (route.length >= 2) routes.set(request.partIndex, route);
  }
  return routes;
}

/**
 * Plans the walkable yard in the building local frame: gate, hub, one spine that
 * slips past the screen wall, and one spur per reachable room. Returns null when
 * the massing has no gate or no main hall, or when the hub itself sits inside a
 * mass -- a defect the caller reports rather than patches with a path through a wall.
 */
export function planCompoundRoutes(
  parts: readonly CompoundPart[],
  yard: { width: number; depth: number },
  /** Structures that stand in the yard without being parts, such as the pagoda. */
  extraBlockers: readonly Blocker[] = []
): CompoundRoutePlan | null {
  const gate = parts.find((part) => part.role === "gate");
  const anchors = parts.filter((part) => part.walkable && ANCHOR_ROLES.has(part.role));
  const mainHall = anchors.length > 0 ? anchors.reduce((rear, item) => (item.z < rear.z ? item : rear)) : undefined;
  if (!gate || !mainHall) return null;

  const blockers: Blocker[] = [...parts.filter((part) => !OPEN_ROLES.has(part.role)), ...extraBlockers];
  const gateInner = gate.z - gate.depth / 2;

  let hub: P = { x: 0, z: mainHall.z + mainHall.depth / 2 + HUB_OFFSET };
  for (let step = 0; step < HUB_STEPS && blockers.some((part) => insidePart(hub, part)); step += 1) {
    hub = { x: hub.x, z: hub.z + HUB_STEP };
  }
  if (blockers.some((part) => insidePart(hub, part))) return null;
  if (hub.z > gateInner - 0.6) return null;

  const seed: P = { x: 0, z: gate.z };
  const screen = parts.find((part) => part.role === "screen-wall");
  let spine: P[];
  if (!screen) {
    spine = [seed, hub];
    if (!legIsClear(seed, hub, blockers)) return null;
  } else {
    // A screen wall stands right behind the gate, so the spine steps sideways first,
    // runs past the wall's end, and only then turns into the court.
    const bend = screen.width / 2 + BEND_CLEARANCE;
    if (bend > yard.width / 2 - 0.8) return null;
    const detour: P[] | null =
      [1, -1]
        .map((side) => [seed, { x: side * bend, z: seed.z }, { x: side * bend, z: hub.z }, hub] as P[])
        .find((candidate) => candidate.every((_, index) => index === 0 || legIsClear(candidate[index - 1], candidate[index], blockers))) ?? null;
    if (!detour) return null;
    spine = detour;
  }

  const requests: YardRouteRequest[] = [];
  parts.forEach((part, index) => {
    if (!part.walkable || !DOOR_ROLES.has(part.role)) return;
    requests.push({ partIndex: index, role: part.role, point: doorPoint(part) });
  });
  const routes = planYardRoutes(hub, requests, yard, blockers);

  const doors: CompoundRoutePlan["doors"] = [];
  const blockedRoles: CompoundPartRole[] = [];
  for (const request of requests) {
    const route = routes.get(request.partIndex);
    if (!route) {
      blockedRoles.push(request.role);
      continue;
    }
    doors.push({ partIndex: request.partIndex, role: request.role, point: request.point, route });
  }

  return { gate: seed, hub, spine, doors, blockedRoles };
}
