import type { TransportGraph } from "../../world/transport/transport-network";
import type { VehicleFrame } from "../vehicles/vehicle-types";
import type { BridgePass } from "../boats/boat-agent";
import { IntersectionReservation } from "./intersection-reservation";
import { NarrowRoadControl } from "./narrow-road-control";
import { RiverTrafficControl } from "./river-traffic-control";
import { emptyTrafficStats, type TrafficStats } from "./traffic-types";

/**
 * Deterministic right-of-way: narrow lanes are claimed by the lowest vehicle id
 * that wants them, junctions get minute tickets, and the river defers to the
 * bridge scheduler inside the boat layer.
 */
export class TrafficController {
  readonly narrow = new NarrowRoadControl();
  readonly intersections = new IntersectionReservation();
  readonly river: RiverTrafficControl;
  private readonly graph: TransportGraph;
  private readonly narrowEdges = new Set<string>();
  private pedestrianYields = 0;
  private bridgeWaiting = 0;

  constructor(graph: TransportGraph, passes: BridgePass[]) {
    this.graph = graph;
    this.river = new RiverTrafficControl(passes);
    for (const edge of graph.network.edges) {
      if (edge.isNarrow) this.narrowEdges.add(edge.id);
    }
  }

  /** The edge a vehicle is physically closest to on its own route. */
  currentEdgeId(frame: VehicleFrame): string | null {
    const route = frame.route;
    if (!route) return null;
    const position = frame.entity.position;
    let best: string | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const edgeId of route.edgeIds) {
      const edge = this.graph.edgeById.get(edgeId);
      if (!edge) continue;
      for (const point of edge.points) {
        const distance = Math.hypot(point.x - position.x, point.z - position.z);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = edgeId;
        }
      }
    }
    return best;
  }

  /** Which way this vehicle travels along an edge, so oncoming carts yield. */
  private directionOn(frame: VehicleFrame, edgeId: string): number {
    const edge = this.graph.edgeById.get(edgeId);
    if (!edge || edge.points.length < 2) return 1;
    const first = edge.points[0]!;
    const last = edge.points[edge.points.length - 1]!;
    const rotation = frame.entity.rotation;
    const projection = (last.x - first.x) * Math.sin(rotation) + (last.z - first.z) * Math.cos(rotation);
    return projection >= 0 ? 1 : -1;
  }

  /** Recomputes lane claims once per simulated minute. */
  update(frames: VehicleFrame[]): void {
    this.narrow.reset();
    const ordered = [...frames].sort((a, b) => a.entity.id.localeCompare(b.entity.id));
    for (const frame of ordered) {
      const edgeId = this.currentEdgeId(frame);
      if (!edgeId || !this.narrowEdges.has(edgeId)) continue;
      this.narrow.claim(edgeId, frame.entity.id, this.directionOn(frame, edgeId));
    }
  }

  /** True while another vehicle owns the narrow lane this one is driving on. */
  narrowHold(vehicleId: string): boolean {
    return this.narrow.isWaiting(vehicleId);
  }

  recordPedestrianYield(): void {
    this.pedestrianYields += 1;
  }

  recordBridgeWait(count: number): void {
    this.bridgeWaiting = count;
  }

  stats(frames: VehicleFrame[]): TrafficStats {
    const stats = emptyTrafficStats();
    stats.narrowEdges = this.narrowEdges.size;
    stats.narrowClaims = this.narrow.claimCount;
    stats.narrowWaits = this.narrow.waitCount;
    stats.intersectionReservations = this.intersections.size;
    stats.pedestrianYields = this.pedestrianYields;
    stats.bridgeWaiting = this.bridgeWaiting;
    stats.blockedVehicles = frames.filter((frame) => frame.entity.movementState === "blocked").length;
    return stats;
  }
}
