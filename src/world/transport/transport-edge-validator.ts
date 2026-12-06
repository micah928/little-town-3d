import type { TownWorld } from "../types";
import type { TransportAssets, TransportEdge, VehicleType } from "./transport-types";
import { VEHICLE_LENGTH, VEHICLE_WIDTH } from "./transport-types";
import { vehicleFits } from "./vehicle-restrictions";

export interface TransportValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const MIN_WIDTH = 1.2;
const MAX_WIDTH = 12;

function finitePoint(point: { x: number; y: number; z: number } | undefined): boolean {
  if (!point) return false;
  return Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z);
}

/**
 * Structural checks for the vehicle network. It never re-derives geometry; it
 * only proves the data a vehicle system will trust is self-consistent.
 */
export function validateTransportNetwork(assets: TransportAssets, town: TownWorld): TransportValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const { network, diagnostics } = assets;
  const nodeIds = new Set(network.nodes.map((node) => node.id));

  if (network.nodes.length < 8) errors.push("transport network has fewer than 8 nodes");
  if (network.edges.length < network.nodes.length - 1) errors.push("transport network is not connected enough to be a street grid");

  for (const node of network.nodes) {
    if (!finitePoint(node.position)) errors.push(`node ${node.id} has a non-finite position`);
    if (node.connectedEdgeIds.length === 0) errors.push(`node ${node.id} is isolated`);
  }

  for (const edge of network.edges) {
    if (!nodeIds.has(edge.fromNodeId) || !nodeIds.has(edge.toNodeId)) {
      errors.push(`edge ${edge.id} references a missing node`);
      continue;
    }
    if (edge.points.length < 2) errors.push(`edge ${edge.id} has fewer than two points`);
    if (edge.points.some((point) => !finitePoint(point))) errors.push(`edge ${edge.id} contains a non-finite point`);
    if (!(edge.length > 0)) errors.push(`edge ${edge.id} has a non-positive length`);
    if (edge.width < MIN_WIDTH - 1e-6 || edge.width > MAX_WIDTH + 1e-6) {
      errors.push(`edge ${edge.id} width ${edge.width} leaves the supported range`);
    }
    if (edge.allowedVehicleTypes.length === 0) warnings.push(`edge ${edge.id} is closed to every vehicle`);
    for (const type of edge.allowedVehicleTypes) {
      const fits = vehicleFits(edge, type, VEHICLE_WIDTH[type], VEHICLE_LENGTH[type]);
      if (!fits) errors.push(`edge ${edge.id} allows ${type} which does not fit`);
    }
  }

  const bridgeEdges = network.edges.filter((edge) => edge.kind === "bridge");
  const bridges = town.bridges ?? [];
  if (bridges.length > 0 && bridgeEdges.length !== bridges.length) {
    errors.push(`expected ${bridges.length} bridge edges, found ${bridgeEdges.length}`);
  }
  for (const edge of bridgeEdges) {
    if (!edge.bridgeId) errors.push(`bridge edge ${edge.id} is not linked to a bridge`);
    if (edge.surface !== "wood") warnings.push(`bridge edge ${edge.id} is not a timber deck`);
  }

  if (diagnostics.waterCrossingEdgeIds.length > 0) {
    errors.push(`edges cross the river outside a bridge: ${diagnostics.waterCrossingEdgeIds.join(", ")}`);
  }
  if (diagnostics.unreachableLoadingZoneIds.length > 0) {
    warnings.push(`loading zones without access: ${diagnostics.unreachableLoadingZoneIds.join(", ")}`);
  }
  if (diagnostics.isolatedNodeIds.length > 0) {
    errors.push(`isolated transport nodes: ${diagnostics.isolatedNodeIds.join(", ")}`);
  }
  if (network.loadingZones.length === 0) errors.push("transport network has no loading zones");

  const zoneNodeIds = new Set(network.loadingZones.map((zone) => zone.nodeId));
  for (const zone of network.loadingZones) {
    if (!zoneNodeIds.has(zone.nodeId) || !nodeIds.has(zone.nodeId)) {
      errors.push(`loading zone ${zone.id} points at a missing node`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/** Vehicles that can reach the other bank through the given bridge. */
export function bridgeVehicleAccess(edges: TransportEdge[], bridgeId: string): VehicleType[] {
  const edge = edges.find((candidate) => candidate.bridgeId === bridgeId);
  return edge ? edge.allowedVehicleTypes : [];
}
