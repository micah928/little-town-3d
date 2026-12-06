import type { WorldPoint3 } from "../../world/coordinates";
import type { VehicleType } from "../../world/transport/transport-types";
import type { VehiclePath } from "./vehicle-pathfinder";

export interface VehicleRoute {
  id: string;
  vehicleId: string;
  vehicleType: VehicleType;
  startLocationId: string;
  targetLocationId: string;
  startNodeId: string;
  targetNodeId: string;
  nodeIds: string[];
  edgeIds: string[];
  points: WorldPoint3[];
  totalDistance: number;
  estimatedTravelSeconds: number;
}

let routeSequence = 0;

export function resetVehicleRouteSequence(): void {
  routeSequence = 0;
}

/** Distance left along a polyline once `travelled` metres have been covered. */
export function remainingRoutePoints(points: WorldPoint3[], travelled: number): WorldPoint3[] {
  if (points.length < 2) return [...points];
  let covered = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const segment = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (covered + segment >= travelled) {
      const t = Math.max(0, Math.min(1, (travelled - covered) / (segment || 1)));
      const cut = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
      return [cut, ...points.slice(i)];
    }
    covered += segment;
  }
  return [points[points.length - 1]!];
}

export function buildVehicleRoute(input: {
  vehicleId: string;
  vehicleType: VehicleType;
  startLocationId: string;
  targetLocationId: string;
  startNodeId: string;
  targetNodeId: string;
  path: VehiclePath;
  speed: number;
}): VehicleRoute {
  routeSequence += 1;
  return {
    id: "vr-" + String(routeSequence).padStart(5, "0"),
    vehicleId: input.vehicleId,
    vehicleType: input.vehicleType,
    startLocationId: input.startLocationId,
    targetLocationId: input.targetLocationId,
    startNodeId: input.startNodeId,
    targetNodeId: input.targetNodeId,
    nodeIds: [...input.path.nodeIds],
    edgeIds: [...input.path.edgeIds],
    points: input.path.points.map((point) => ({ ...point })),
    totalDistance: input.path.distance,
    estimatedTravelSeconds: Math.round((input.path.distance / Math.max(0.2, input.speed)) * 10) / 10,
  };
}
