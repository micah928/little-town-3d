import type { TransportGraph } from "../../world/transport/transport-network";
import type { VehicleRoute } from "./vehicle-route-builder";

export interface VehicleRouteValidation {
  valid: boolean;
  errors: string[];
}

/** Re-checks a cached route against the live graph before a vehicle drives it. */
export function validateVehicleRoute(graph: TransportGraph, route: VehicleRoute): VehicleRouteValidation {
  const errors: string[] = [];
  if (route.points.length < 2) errors.push(`route ${route.id} has fewer than two points`);
  if (!(route.totalDistance > 0)) errors.push(`route ${route.id} has no distance`);
  let walked = 0;
  for (let i = 0; i < route.edgeIds.length; i += 1) {
    const edge = graph.edgeById.get(route.edgeIds[i]!);
    if (!edge) {
      errors.push(`route ${route.id} references missing edge ${route.edgeIds[i]}`);
      continue;
    }
    if (!edge.allowedVehicleTypes.includes(route.vehicleType)) {
      errors.push(`edge ${edge.id} does not admit ${route.vehicleType}`);
    }
    const from = route.nodeIds[i];
    const to = route.nodeIds[i + 1];
    if (from && to && !((edge.fromNodeId === from && edge.toNodeId === to) || (edge.fromNodeId === to && edge.toNodeId === from))) {
      errors.push(`edge ${edge.id} does not link ${from} to ${to}`);
    }
    walked += edge.length;
  }
  if (Math.abs(walked - route.totalDistance) > 0.05) {
    errors.push(`route ${route.id} distance ${route.totalDistance} does not match its edges (${walked.toFixed(2)})`);
  }
  return { valid: errors.length === 0, errors };
}
