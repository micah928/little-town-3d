/** Where a venue sits on the map, from the world the city was built with. */
import type { TownWorld } from "../../world/types";

export function venueCentre(world: TownWorld, venueId: string): { x: number; z: number } | null {
  const green = world.greenSpaces.find((space) => space.id === venueId);
  if (green) return { x: green.center.x, z: green.center.z };
  const dock = world.docks?.find((entry) => entry.id === venueId);
  if (dock) return { x: dock.position.x, z: dock.position.z };
  const bridge = world.bridges?.find((entry) => entry.id === venueId);
  if (bridge) return { x: bridge.center.x, z: bridge.center.z };
  const road = world.roads.edges.find((edge) => edge.id === venueId);
  if (road && road.points.length > 0) {
    const middle = road.points[Math.floor(road.points.length / 2)];
    return { x: middle.x, z: middle.z };
  }
  return null;
}
