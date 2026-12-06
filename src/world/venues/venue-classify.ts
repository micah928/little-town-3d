import type { HistoricalArchetype } from "../../data/styles/northern-song/architecture-config";
import type { TownWorld } from "../types";
import type { WorldPoint2 } from "../coordinates";
import { venueProfile } from "./venue-profiles";
import type { VenueKind, VenueSite } from "./venue-types";

const MIN_STREET_LENGTH = 10;

/**
 * Reads the real town and names the ground that can be dressed. Nothing here
 * invents a venue: every site points back at a road edge, a building, a dock,
 * a bridge end or a park polygon.
 */
export function classifyVenues(world: TownWorld): VenueSite[] {
  const venues: VenueSite[] = [];

  for (const edge of world.roads.edges) {
    const length = polylineLength(edge.points);
    if (length < MIN_STREET_LENGTH) continue;
    const kind = streetVenueKind(edge.streetClass);
    if (!kind) continue;
    const mid = polylineMidpoint(edge.points);
    const rotation = polylineBearing(edge.points);
    venues.push(site(`venue-road-${edge.id}`, kind, mid, rotation, length, edge.width, { roadId: edge.id }));
  }

  for (const building of world.buildings) {
    const archetype = building.historical?.archetype;
    const kind = buildingVenueKind(archetype);
    if (!kind) continue;
    const entrance = building.entrance;
    const front = Math.atan2(entrance.z - building.position.z, entrance.x - building.position.x);
    const rotation = front + Math.PI / 2;
    venues.push(
      site(
        `venue-building-${building.id}`,
        kind,
        { x: entrance.x, z: entrance.z },
        rotation,
        Math.max(8, Math.min(18, building.width)),
        Math.max(6, Math.min(12, building.depth * 0.6)),
        { buildingId: building.id }
      )
    );
  }

  for (const dock of world.docks ?? []) {
    venues.push(
      site(`venue-dock-${dock.id}`, "dock-yard", { x: dock.position.x, z: dock.position.z }, dock.rotation, Math.max(8, dock.width), 9, {
        dockId: dock.id,
      })
    );
  }

  for (const bridge of world.bridges ?? []) {
    const dx = bridge.end.x - bridge.start.x;
    const dz = bridge.end.z - bridge.start.z;
    const length = Math.hypot(dx, dz);
    if (length < 1) continue;
    const ux = dx / length;
    const uz = dz / length;
    const half = 9;
    for (const end of ["start", "end"] as const) {
      const point = end === "start" ? bridge.start : bridge.end;
      const sign = end === "start" ? -1 : 1;
      venues.push(
        site(
          `venue-bridge-${bridge.id}-${end}`,
          "bridgehead-street",
          { x: point.x + ux * sign * (half + 2), z: point.z + uz * sign * (half + 2) },
          bridge.rotation,
          half * 2,
          Math.max(10, bridge.deckWidth + 8),
          { bridgeId: bridge.id }
        )
      );
    }
  }

  for (const green of world.greenSpaces) {
    if (green.kind === "median") continue;
    const radius = Math.sqrt(green.area / Math.PI);
    venues.push(
      site(`venue-park-${green.id}`, "public-park", green.center, 0, Math.min(40, radius * 2), Math.min(30, radius * 1.6), {})
    );
  }

  venues.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return venues;
}

function site(
  id: string,
  kind: VenueKind,
  center: WorldPoint2,
  rotation: number,
  length: number,
  width: number,
  refs: Pick<VenueSite, "roadId" | "buildingId" | "dockId" | "bridgeId">
): VenueSite {
  return {
    id,
    kind,
    profileId: venueProfile(kind).id,
    center: { x: round(center.x, 3), z: round(center.z, 3) },
    rotation: round(rotation, 4),
    length: round(length, 3),
    width: round(width, 3),
    ...refs,
  };
}

function streetVenueKind(streetClass: string | undefined): VenueKind | null {
  switch (streetClass) {
    case "market-main":
      return "market-street";
    case "bridge-approach":
      return "bridgehead-street";
    case "riverside":
      return "riverside-walk";
    case "connector":
      return "connector-street";
    case "alley":
      return "residential-lane";
    default:
      return null;
  }
}

function buildingVenueKind(archetype: HistoricalArchetype | undefined): VenueKind | null {
  switch (archetype) {
    case "temple":
      return "temple-court";
    case "yamen":
      return "yamen-front";
    case "school":
      return "school-court";
    case "courtyard-mansion":
      return "mansion-court";
    case "teahouse":
    case "restaurant":
    case "inn":
      return "teahouse-front";
    default:
      return null;
  }
}

export function polylineLength(points: readonly WorldPoint2[]): number {
  let total = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    total += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
  }
  return total;
}

export function polylineMidpoint(points: readonly WorldPoint2[]): WorldPoint2 {
  const target = polylineLength(points) / 2;
  let walked = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const segment = Math.hypot(b.x - a.x, b.z - a.z);
    if (walked + segment >= target && segment > 0) {
      const t = (target - walked) / segment;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    }
    walked += segment;
  }
  return points[0] ?? { x: 0, z: 0 };
}

/** Bearing of the longest segment, so a bent street still reads along its run. */
export function polylineBearing(points: readonly WorldPoint2[]): number {
  let best = 0;
  let bestLength = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length > bestLength) {
      bestLength = length;
      best = Math.atan2(b.z - a.z, b.x - a.x);
    }
  }
  return best;
}

function round(value: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}
