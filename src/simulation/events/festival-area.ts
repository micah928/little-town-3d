import type { TownWorld, RoadEdge } from "../../world/types";

export interface FestivalBankAnchor {
  roadId: string;
  point: { x: number; z: number };
  bank: "north" | "south";
}

export interface FestivalArea {
  bridgeId: string;
  bridgeCenter: { x: number; z: number };
  north: FestivalBankAnchor | null;
  south: FestivalBankAnchor | null;
  primary: FestivalBankAnchor | null;
}

function nearestPoint(edge: RoadEdge, center: { x: number; z: number }): { point: { x: number; z: number }; distance: number } | null {
  let best: { point: { x: number; z: number }; distance: number } | null = null;
  for (const point of edge.points) {
    const distance = Math.hypot(point.x - center.x, point.z - center.z);
    if (!best || distance < best.distance) best = { point: { x: point.x, z: point.z }, distance };
  }
  return best;
}

/**
 * Finds the two walkable bank approaches to the landmark bridge. It is pure
 * world data: event ids and capacities are not touched, only which road the
 * festival asks the crowd and label layers to gather on.
 */
export function planFestivalArea(world: TownWorld): FestivalArea | null {
  const bridges = world.bridges ?? [];
  const bridge = bridges.find((item) => item.landmark) ?? bridges.find((item) => item.id === "bridge-rainbow") ?? bridges[0];
  if (!bridge) return null;
  const river = world.river;
  const riverHalf = river ? river.width * 0.5 : 0;
  let north: FestivalBankAnchor | null = null;
  let south: FestivalBankAnchor | null = null;
  for (const edge of world.roads.edges) {
    if (edge.id === bridge.roadId) continue;
    if (edge.width < 4) continue;
    const nearest = nearestPoint(edge, bridge.center);
    if (!nearest || nearest.distance < Math.max(12, bridge.deckWidth * 0.5 + 7.5) || nearest.distance > 92) continue;
    if (nearest.point.z > bridge.center.z - riverHalf && nearest.point.z < bridge.center.z + riverHalf) continue;
    const dock = (world.docks ?? []).some((item) => Math.hypot(item.position.x - nearest.point.x, item.position.z - nearest.point.z) < 6.5);
    if (dock) continue;
    const bank: "north" | "south" = nearest.point.z < bridge.center.z ? "north" : "south";
    const candidate: FestivalBankAnchor = { roadId: edge.id, point: nearest.point, bank };
    if (bank === "north" && (!north || nearest.distance < Math.hypot(north.point.x - bridge.center.x, north.point.z - bridge.center.z))) north = candidate;
    if (bank === "south" && (!south || nearest.distance < Math.hypot(south.point.x - bridge.center.x, south.point.z - bridge.center.z))) south = candidate;
  }
  return {
    bridgeId: bridge.id,
    bridgeCenter: { x: bridge.center.x, z: bridge.center.z },
    north,
    south,
    primary: north ?? south,
  };
}
