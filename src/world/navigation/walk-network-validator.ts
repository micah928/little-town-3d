import type { TownWorld } from "../types";
import type { NavigationAssets, WalkEdge } from "./navigation-types";
import { riverDistance } from "../river/river-geometry";

export interface WalkNetworkValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/** Endpoint drift past this means an edge and its node disagree about where it starts. */
const ENDPOINT_TOLERANCE = 0.05;

const WIDTH_LIMITS: Partial<Record<WalkEdge["kind"], [number, number]>> = {
  street: [3, 12],
  alley: [2.4, 6],
  riverside: [2.4, 6],
  bridge: [4, 6],
  plaza: [1.5, 6],
  courtyard: [2, 4],
  "entrance-connector": [1.2, 3],
  "dock-connector": [1.2, 4],
};

/** Structural checks only: geometry legality, water isolation and entrance wiring. */
export function validateWalkNetwork(assets: NavigationAssets, town: TownWorld): WalkNetworkValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const { network, entrances, diagnostics } = assets;
  const nodeById = new Map(network.nodes.map((node) => [node.id, node] as const));

  if (network.nodes.length < 8) errors.push("walk network has too few nodes");
  if (network.edges.length < network.nodes.length - 1) errors.push("walk network is not connected enough to span the town");

  for (const node of network.nodes) {
    if (!Number.isFinite(node.position.x) || !Number.isFinite(node.position.y) || !Number.isFinite(node.position.z)) {
      errors.push(`node ${node.id} has a non-finite position`);
    }
    if (node.connectedEdgeIds.length === 0) errors.push(`node ${node.id} (${node.type}) is isolated`);
  }

  for (const edge of network.edges) {
    if (!nodeById.has(edge.fromNodeId) || !nodeById.has(edge.toNodeId)) {
      errors.push(`edge ${edge.id} references a missing node`);
    }
    if (edge.points.length < 2) errors.push(`edge ${edge.id} has fewer than two path points`);
    const fromNode = nodeById.get(edge.fromNodeId);
    const toNode = nodeById.get(edge.toNodeId);
    const first = edge.points[0];
    const last = edge.points[edge.points.length - 1];
    if (fromNode && first && Math.hypot(first.x - fromNode.position.x, first.y - fromNode.position.y, first.z - fromNode.position.z) > ENDPOINT_TOLERANCE) {
      errors.push(`edge ${edge.id} starts ${ENDPOINT_TOLERANCE} m or more away from node ${fromNode.id}`);
    }
    if (toNode && last && Math.hypot(last.x - toNode.position.x, last.y - toNode.position.y, last.z - toNode.position.z) > ENDPOINT_TOLERANCE) {
      errors.push(`edge ${edge.id} ends ${ENDPOINT_TOLERANCE} m or more away from node ${toNode.id}`);
    }
    if (!Number.isFinite(edge.length) || edge.length <= 0) errors.push(`edge ${edge.id} has an invalid length`);
    if (!Number.isFinite(edge.costFactor) || edge.costFactor < 1) errors.push(`edge ${edge.id} has an invalid cost factor`);
    const limit = WIDTH_LIMITS[edge.kind];
    if (limit && (edge.width < limit[0] || edge.width > limit[1])) {
      errors.push(`edge ${edge.id} (${edge.kind}) width ${edge.width} outside ${limit[0]}..${limit[1]} m`);
    }
    if (edge.kind === "bridge" && !town.bridges?.length) errors.push(`bridge edge ${edge.id} exists without any bridge`);
  }

  // A standing-length island strands residents: every walkable node must be reachable.
  const adjacency = new Map<string, string[]>();
  for (const node of network.nodes) adjacency.set(node.id, []);
  for (const edge of network.edges) {
    if (!edge.accessible) continue;
    adjacency.get(edge.fromNodeId)?.push(edge.toNodeId);
    adjacency.get(edge.toNodeId)?.push(edge.fromNodeId);
  }
  const seen = new Set<string>();
  const components: string[][] = [];
  for (const node of network.nodes) {
    if (seen.has(node.id)) continue;
    const stack = [node.id];
    seen.add(node.id);
    const members: string[] = [];
    while (stack.length > 0) {
      const current = stack.pop()!;
      members.push(current);
      for (const next of adjacency.get(current) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        stack.push(next);
      }
    }
    components.push(members);
  }
  if (components.length > 1) {
    const smallest = components.reduce((a, b) => (a.length <= b.length ? a : b));
    errors.push('walk network has ' + components.length + ' disconnected components; smallest holds ' + smallest.length + ' node(s) e.g. ' + smallest[0]);
  }
  if (town.river) {
    for (const edge of network.edges) {
      if (edge.kind === "bridge") continue;
      if (edgeCrossesWater(edge, town)) errors.push(`edge ${edge.id} (${edge.kind}) crosses the river`);
    }
  }

  if ((town.bridges?.length ?? 0) > 0 && diagnostics.bridgeEdgeCount !== town.bridges?.length) {
    errors.push(`expected ${town.bridges?.length} bridge walk edges, found ${diagnostics.bridgeEdgeCount}`);
  }

  for (const building of town.buildings) {
    const entrance = entrances.find((entry) => entry.buildingId === building.id);
    if (!entrance) {
      errors.push(`building ${building.id} has no walkable entrance`);
      continue;
    }
    const gate = nodeById.get(entrance.connectedWalkNodeId);
    if (!gate) errors.push(`entrance of ${building.id} points at a missing walk node`);
    const facadeOffset = Math.hypot(building.entrance.x - building.position.x, building.entrance.z - building.position.z);
    if (facadeOffset < 0.6) errors.push(`entrance of ${building.id} sits on the footprint centre`);
    const gateOffset = Math.hypot(entrance.position.x - building.position.x, entrance.position.z - building.position.z);
    if (gateOffset < facadeOffset - 0.05) {
      warnings.push(`entrance gate of ${building.id} sits behind the facade`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

function edgeCrossesWater(edge: WalkEdge, town: TownWorld): boolean {
  const river = town.river;
  if (!river) return false;
  for (let i = 1; i < edge.points.length; i++) {
    const a = edge.points[i - 1];
    const b = edge.points[i];
    const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      if (riverDistance(river, { x, z }) < river.width / 2 - 0.4) return true;
    }
  }
  return false;
}
