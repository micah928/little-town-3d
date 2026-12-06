import type { Building, TownWorld } from "../types";
import type { WorldPoint2, WorldPoint3 } from "../coordinates";
import type { EntranceSeed } from "./entrance-types";
import type { EntranceType } from "./navigation-types";

function outward(center: WorldPoint2, point: WorldPoint3): WorldPoint2 {
  const dx = point.x - center.x;
  const dz = point.z - center.z;
  const length = Math.hypot(dx, dz);
  if (length < 1e-6) return { x: 0, z: 1 };
  return { x: dx / length, z: dz / length };
}

export function entranceTypeFor(building: Building): EntranceType {
  const archetype = building.historical?.archetype;
  if (archetype === "warehouse" || archetype === "workshop") return "service";
  if (archetype === "house") return "residential";
  if (archetype) return "main";
  if (building.type === "house" || building.type === "townhouse" || building.type === "apartment") {
    return "residential";
  }
  return "main";
}

/**
 * A door becomes a walkable point by stepping 0.9 m outside the facade, so the
 * gate never sits inside the wall. The outward direction is measured from the
 * footprint centre to the stored entrance, which already sits on the street side.
 */
export function planEntrances(town: TownWorld): EntranceSeed[] {
  const seeds: EntranceSeed[] = [];
  for (const building of town.buildings) {
    const direction = outward(building.position, building.entrance);
    const gate: WorldPoint3 = {
      x: round(building.entrance.x + direction.x * 0.9),
      y: 0,
      z: round(building.entrance.z + direction.z * 0.9),
    };
    seeds.push({
      buildingId: building.id,
      position: gate,
      direction: { x: round(direction.x), z: round(direction.z) },
      type: entranceTypeFor(building),
    });
  }
  return seeds.sort((a, b) => a.buildingId.localeCompare(b.buildingId));
}

export function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
