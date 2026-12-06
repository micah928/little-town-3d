import type { TownWorld } from "../types";
import { riverDistance } from "../river/river-geometry";
import { MIN_CHANNEL_DEPTH } from "./waterway-generator";
import type { WaterwayAssets } from "./waterway-types";

export interface WaterwayValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const MIN_SLOT_GAP = 6;
const MIN_EDGE_DEPTH = 1;

export function validateWaterway(assets: WaterwayAssets, town: TownWorld): WaterwayValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const { network, diagnostics } = assets;
  const nodeIds = new Set(network.nodes.map((node) => node.id));

  if (network.nodes.length < 8) errors.push("waterway has fewer than 8 nodes");
  if (network.edges.length < network.nodes.length - 1) errors.push("waterway is not a connected channel");
  for (const node of network.nodes) {
    if (!Number.isFinite(node.position.x) || !Number.isFinite(node.position.z)) {
      errors.push(`waterway node ${node.id} is not finite`);
    }
    if (node.connectedEdgeIds.length === 0) errors.push(`waterway node ${node.id} is isolated`);
  }
  for (const edge of network.edges) {
    if (!nodeIds.has(edge.fromNodeId) || !nodeIds.has(edge.toNodeId)) {
      errors.push(`waterway edge ${edge.id} references a missing node`);
    }
    if (edge.points.length < 2) errors.push(`waterway edge ${edge.id} has fewer than two points`);
    if (!(edge.length > 0)) errors.push(`waterway edge ${edge.id} has no length`);
    if (edge.depth < MIN_EDGE_DEPTH) warnings.push(`waterway edge ${edge.id} is very shallow (${edge.depth} m)`);
    if (edge.width < 3) warnings.push(`waterway edge ${edge.id} is narrow (${edge.width} m)`);
  }
  if (town.river) {
    for (const edge of network.edges) {
      for (const point of edge.points) {
        if (riverDistance(town.river, point) > town.river.width / 2 + 0.5) {
          errors.push(`waterway edge ${edge.id} leaves the river channel`);
          break;
        }
      }
    }
  }
  if (diagnostics.shallowEdgeIds.length > 0) warnings.push(`shallow channel segments: ${diagnostics.shallowEdgeIds.join(", ")}`);
  if (diagnostics.slotsOutsideWaterIds.length > 0) {
    errors.push(`dock slots outside the river: ${diagnostics.slotsOutsideWaterIds.join(", ")}`);
  }
  const expectedApproaches = (town.bridges ?? []).length * 2;
  if (diagnostics.bridgeApproachCount !== expectedApproaches) {
    errors.push(`expected ${expectedApproaches} bridge approach nodes, found ${diagnostics.bridgeApproachCount}`);
  }
  if (network.slots.length < (town.docks ?? []).length) {
    warnings.push("some docks have no docking slot");
  }
  for (let i = 0; i < network.slots.length; i += 1) {
    for (let j = i + 1; j < network.slots.length; j += 1) {
      const a = network.slots[i]!;
      const b = network.slots[j]!;
      if (Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) < MIN_SLOT_GAP) {
        warnings.push(`dock slots ${a.id} and ${b.id} are closer than ${MIN_SLOT_GAP} m`);
      }
    }
  }
  if (Math.min(...network.edges.map((edge) => edge.depth)) < MIN_CHANNEL_DEPTH) {
    warnings.push("channel contains segments shallower than the minimum boat draft allowance");
  }
  return { valid: errors.length === 0, errors, warnings };
}
