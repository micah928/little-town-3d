import type { TownWorld } from "../../world/types";
import type { NavigationAssets, WalkNode } from "../../world/navigation/navigation-types";

/** Walk-node resolution kept apart from the phase-3 place registry (simulation/locations.ts). */
export interface NavigationLocationIndex {
  nodeIdFor(locationId: string): string | null;
  locationIdFor(nodeId: string): string | null;
}

/** Search radii: a gate sits 0.9 m off the facade, a road sample sits on the network. */
const DOCK_RADIUS = 1.5;
const GREEN_RADIUS = 8;
const ROAD_RADIUS = 6;
const ROAD_FALLBACK_RADIUS = 24;

/**
 * Residents address places by world id ("bldg-0020", "dock-0003", "edge-004", "green-block-003");
 * the walk network addresses them by node. This is the only place the two vocabularies meet.
 */
export function buildLocationIndex(town: TownWorld, assets: NavigationAssets): NavigationLocationIndex {
  const byLocation = new Map<string, string>();
  const byNode = new Map<string, string>();

  for (const entrance of assets.entrances) {
    byLocation.set(entrance.buildingId, entrance.connectedWalkNodeId);
    byNode.set(entrance.connectedWalkNodeId, entrance.buildingId);
  }

  const dockNodes = assets.network.nodes.filter((node) => node.type === "dock");
  for (const dock of town.docks ?? []) {
    const node = nearestNode(dockNodes, dock.position, DOCK_RADIUS);
    if (!node) continue;
    byLocation.set(dock.id, node.id);
    byNode.set(node.id, dock.id);
  }

  const parkNodes = assets.network.nodes.filter((node) => node.type === "plaza");
  for (const green of town.greenSpaces) {
    const node = nearestNode(parkNodes, green.center, GREEN_RADIUS);
    if (!node) continue;
    byLocation.set(green.id, node.id);
  }

  const streetNodes = assets.network.nodes.filter((node) => node.type === "street" || node.type === "alley" || node.type === "intersection");
  for (const edge of town.roads.edges) {
    // A road edge that crosses the river was dropped from the walk network, so fall
    // back to the nearest walkable node (usually the riverside or a bridge head).
    const node = nearestOnPolyline(streetNodes, edge.points, ROAD_RADIUS) ?? nearestOnPolyline(assets.network.nodes, edge.points, ROAD_FALLBACK_RADIUS);
    if (!node) continue;
    byLocation.set(edge.id, node.id);
  }

  return {
    nodeIdFor: (locationId) => byLocation.get(locationId) ?? null,
    locationIdFor: (nodeId) => byNode.get(nodeId) ?? null,
  };
}

function nearestNode(nodes: WalkNode[], point: { x: number; z: number }, radius: number): WalkNode | null {
  let best: WalkNode | null = null;
  let bestDistance = radius;
  for (const node of nodes) {
    const distance = Math.hypot(node.position.x - point.x, node.position.z - point.z);
    if (distance < bestDistance) {
      best = node;
      bestDistance = distance;
    }
  }
  return best;
}

function nearestOnPolyline(nodes: WalkNode[], points: { x: number; z: number }[], radius: number): WalkNode | null {
  let best: WalkNode | null = null;
  let bestDistance = radius;
  for (const point of points) {
    for (const node of nodes) {
      const distance = Math.hypot(node.position.x - point.x, node.position.z - point.z);
      if (distance < bestDistance) {
        best = node;
        bestDistance = distance;
      }
    }
  }
  return best;
}
