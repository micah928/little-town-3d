import * as THREE from "three";
import type { WorldPoint3 } from "../../world/coordinates";
import type { PortFacility } from "../../world/ports/port-types";
import type { TransportNetwork } from "../../world/transport/transport-types";
import type { DockingSlot, WaterwayNetwork } from "../../world/waterway/waterway-types";

/** Below this an approach spur is just noise on top of the node marker. */
const MIN_SPUR_LENGTH = 0.6;
/** Safety valve: a malformed network can never allocate an unbounded buffer. */
const MAX_SPURS = 4096;

/** A built debug buffer plus how many primitives it holds (0 = nothing to draw). */
export interface DebugGeometry {
  geometry: THREE.BufferGeometry;
  count: number;
}

function fromPositions(positions: number[], count: number): DebugGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return { geometry, count };
}

/** Every polyline of the network flattened into one segment buffer. */
export function polylineSegments(
  polylines: readonly { points: readonly WorldPoint3[] }[],
  lift: number
): DebugGeometry {
  const positions: number[] = [];
  let count = 0;
  for (const polyline of polylines) {
    for (let index = 0; index < polyline.points.length - 1; index += 1) {
      const a = polyline.points[index];
      const b = polyline.points[index + 1];
      positions.push(a.x, a.y + lift, a.z, b.x, b.y + lift, b.z);
      count += 1;
    }
  }
  return fromPositions(positions, count);
}

/** Both banks of every waterway edge, offset by half its declared width. */
export function waterwayBanks(network: WaterwayNetwork): DebugGeometry {
  const positions: number[] = [];
  let count = 0;
  for (const edge of network.edges) {
    const half = Math.max(edge.width, 0.5) / 2;
    for (let index = 0; index < edge.points.length - 1; index += 1) {
      const a = edge.points[index];
      const b = edge.points[index + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 1e-6) continue;
      const nx = (-dz / length) * half;
      const nz = (dx / length) * half;
      positions.push(a.x + nx, a.y + 0.05, a.z + nz, b.x + nx, b.y + 0.05, b.z + nz);
      positions.push(a.x - nx, a.y + 0.05, a.z - nz, b.x - nx, b.y + 0.05, b.z - nz);
      count += 2;
    }
  }
  return fromPositions(positions, count);
}

/**
 * Direction arrows sampled along every waterway edge. The channel tangent is
 * real network data; spacing and arrow size are the only display constants.
 */
export function flowArrows(network: WaterwayNetwork, spacing = 18, lift = 0.12): DebugGeometry {
  const positions: number[] = [];
  let count = 0;
  for (const edge of network.edges) {
    for (let index = 0; index < edge.points.length - 1; index += 1) {
      const a = edge.points[index];
      const b = edge.points[index + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 1e-6) continue;
      const ux = dx / length;
      const uz = dz / length;
      const nx = -uz;
      const nz = ux;
      for (let distance = spacing * 0.5; distance < length; distance += spacing) {
        const x = a.x + ux * distance;
        const z = a.z + uz * distance;
        const y = a.y + lift;
        const tipX = x + ux * 1.8;
        const tipZ = z + uz * 1.8;
        const backX = x + ux * 0.55;
        const backZ = z + uz * 0.55;
        positions.push(x, y, z, tipX, y, tipZ);
        positions.push(tipX, y, tipZ, backX + nx * 0.55, y, backZ + nz * 0.55);
        positions.push(tipX, y, tipZ, backX - nx * 0.55, y, backZ - nz * 0.55);
        count += 3;
      }
    }
  }
  return fromPositions(positions, count);
}

/** Node markers, drawn as points rather than segments. */
export function pointGeometry(points: readonly WorldPoint3[], lift: number): DebugGeometry {
  const positions: number[] = [];
  for (const point of points) positions.push(point.x, point.y + lift, point.z);
  return fromPositions(positions, points.length);
}

/** A flat cross per point, used for loading zones so they read differently from nodes. */
export function crossTicks(points: readonly WorldPoint3[], lift: number, size: number): DebugGeometry {
  const positions: number[] = [];
  for (const point of points) {
    const y = point.y + lift;
    positions.push(point.x - size, y, point.z, point.x + size, y, point.z);
    positions.push(point.x, y, point.z - size, point.x, y, point.z + size);
  }
  return fromPositions(positions, points.length * 2);
}

/**
 * The static seams a logistics route runs through: each facility to its street
 * node, and each dock to its berths. Live vehicle polylines stay in the sim, so
 * the overlay never has to rewrite a buffer per frame.
 */
export function logisticsSpurs(
  network: TransportNetwork,
  facilities: readonly PortFacility[],
  slots: readonly DockingSlot[]
): DebugGeometry {
  const nodes = new Map(network.nodes.map((node) => [node.id, node.position]));
  const berths = new Map(slots.map((slot) => [slot.id, slot.position]));
  const positions: number[] = [];
  let count = 0;

  const add = (a: WorldPoint3, b: WorldPoint3, lift: number): void => {
    if (count >= MAX_SPURS) return;
    if (Math.hypot(b.x - a.x, b.z - a.z) < MIN_SPUR_LENGTH) return;
    positions.push(a.x, a.y + lift, a.z, b.x, b.y + lift, b.z);
    count += 1;
  };

  for (const facility of facilities) {
    const node = nodes.get(facility.nodeId);
    if (node) add(facility.position, node, 0.14);
    for (const slotId of facility.slotIds) {
      const berth = berths.get(slotId);
      if (berth) add(facility.position, berth, 0.1);
    }
  }
  return fromPositions(positions, count);
}
