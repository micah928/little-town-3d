import type { TownWorld } from "../../world/types";

export interface AnchorPoint {
  x: number;
  z: number;
}

function polylineMidpoint(points: readonly { x: number; z: number }[]): AnchorPoint | null {
  if (points.length === 0) return null;
  if (points.length === 1) return { x: points[0].x, z: points[0].z };
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  }
  let walked = 0;
  const half = total / 2;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const segment = Math.hypot(b.x - a.x, b.z - a.z);
    if (walked + segment >= half) {
      const t = segment === 0 ? 0 : (half - walked) / segment;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    }
    walked += segment;
  }
  const last = points[points.length - 1];
  return { x: last.x, z: last.z };
}

/**
 * Where a venue id physically is, so a label can float over it. Venue ids come
 * from the event manager: road edges, green spaces, docks, bridges, buildings,
 * and the synthetic water course (which has no single point).
 */
export function venueAnchor(world: TownWorld, venueId: string): AnchorPoint | null {
  if (venueId.startsWith("water:")) {
    const river = world.river?.centerline;
    return river ? polylineMidpoint(river) : null;
  }

  const edge = world.roads.edges.find((candidate) => candidate.id === venueId);
  if (edge) return polylineMidpoint(edge.points);

  const green = world.greenSpaces.find((candidate) => candidate.id === venueId);
  if (green) return { x: green.center.x, z: green.center.z };

  const dock = world.docks?.find((candidate) => candidate.id === venueId);
  if (dock) return { x: dock.position.x, z: dock.position.z };

  const bridge = world.bridges?.find((candidate) => candidate.id === venueId);
  if (bridge) {
    const road = world.roads.edges.find((candidate) => candidate.id === bridge.roadId);
    if (road) return polylineMidpoint(road.points);
  }

  const building = world.buildings.find((candidate) => candidate.id === venueId);
  if (building) return { x: building.entrance.x, z: building.entrance.z };

  return null;
}
