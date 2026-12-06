import type { Building } from "../types";
import type { CompoundPartRole } from "../types/compound-massing";

export interface CourtyardNode {
  /** Stable within one building: the gate, the yard hub, or the door of one part. */
  key: string;
  x: number;
  z: number;
  type: "gate" | "court" | "door";
  partRole?: CompoundPartRole;
}

export interface CourtyardEdge {
  from: string;
  to: string;
  /** Full polyline in world coordinates, including both ends. */
  points: Array<{ x: number; z: number }>;
  width: number;
}

export interface CourtyardPath {
  nodes: CourtyardNode[];
  edges: CourtyardEdge[];
  /** Walkable rooms whose door could not be reached without crossing another mass. */
  blockedPartRoles: CompoundPartRole[];
}

function toWorld(building: Building, p: { x: number; z: number }): { x: number; z: number } {
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  return {
    x: building.position.x + p.x * cos + p.z * sin,
    z: building.position.z - p.x * sin + p.z * cos,
  };
}

/**
 * The yard inside a walled compound is walkable ground the street graph never saw.
 * The massing generator already planned it in the building local frame -- which
 * door each room opens, and which legs reach it without crossing a mass -- so this
 * only replays the plan in world coordinates and names the nodes.
 */
export function planCourtyardPath(building: Building): CourtyardPath | null {
  const compound = building.historical?.compound;
  if (!compound || compound.paths.length === 0) return null;
  const spine = compound.paths.find((path) => path.kind === "spine");
  if (!spine || spine.points.length < 2) return null;

  const first = spine.points[0];
  const hub = spine.points[spine.points.length - 1];
  const worldGate = toWorld(building, first);
  const worldHub = toWorld(building, hub);
  const nodes: CourtyardNode[] = [
    { key: "gate", x: worldGate.x, z: worldGate.z, type: "gate" },
    { key: "court", x: worldHub.x, z: worldHub.z, type: "court" },
  ];
  const edges: CourtyardEdge[] = [
    { from: "gate", to: "court", points: spine.points.map((point) => toWorld(building, point)), width: spine.width },
  ];

  for (const path of compound.paths) {
    if (path.kind !== "spur" || path.toPartIndex === undefined || !path.toRole) continue;
    const door = path.points[path.points.length - 1];
    const worldDoor = toWorld(building, door);
    const key = "door-" + path.toPartIndex;
    nodes.push({ key, x: worldDoor.x, z: worldDoor.z, type: "door", partRole: path.toRole });
    edges.push({ from: "court", to: key, points: path.points.map((point) => toWorld(building, point)), width: path.width });
  }

  return { nodes, edges, blockedPartRoles: [...compound.blockedRoles] };
}
