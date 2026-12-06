import type { Building, TownWorld } from "../world/types";
import type { HistoricalArchetype } from "../data/styles/northern-song/architecture-config";

export type LocationKind = "building" | "dock" | "road" | "park";

export interface LocationInfo {
  id: string;
  kind: LocationKind;
  label: string;
  /** 2D centre, used only to pick the nearest candidate. */
  position: { x: number; z: number };
  archetype?: HistoricalArchetype;
  ownerName?: string;
}

/** Read-only lookup over everything a schedule may point at. */
export interface LocationIndex {
  byId: Map<string, LocationInfo>;
  houses: string[];
  teahouses: string[];
  restaurants: string[];
  pharmacies: string[];
  marketRoads: string[];
  riversideRoads: string[];
  parks: string[];
  schools: string[];
  temples: string[];
}

const ARCHETYPE_LABELS: Partial<Record<HistoricalArchetype, string>> = {
  house: "民居",
  storefront: "店铺",
  restaurant: "酒楼",
  teahouse: "茶坊",
  inn: "客店",
  pharmacy: "药铺",
  workshop: "作坊",
  warehouse: "货栈",
  "courtyard-mansion": "宅邸",
  yamen: "衙门",
  school: "学堂",
  temple: "寺庙",
};

export function buildLocationIndex(town: TownWorld): LocationIndex {
  const byId = new Map<string, LocationInfo>();
  const houses: string[] = [];
  const teahouses: string[] = [];
  const restaurants: string[] = [];
  const pharmacies: string[] = [];
  const marketRoads: string[] = [];
  const riversideRoads: string[] = [];
  const parks: string[] = [];
  const schools: string[] = [];
  const temples: string[] = [];

  const shopNames = new Map<string, string>();
  for (const shop of town.shops ?? []) shopNames.set(shop.buildingId, shop.board);

  for (const building of town.buildings) {
    const archetype = building.historical?.archetype;
    byId.set(building.id, {
      id: building.id,
      kind: "building",
      label: `${ARCHETYPE_LABELS[archetype ?? "house"] ?? "建筑"} ${shopNames.get(building.id) ?? building.id.replace("building-", "#")}`,
      position: { x: building.position.x, z: building.position.z },
      archetype,
    });
    if (archetype === "house" || archetype === "courtyard-mansion") houses.push(building.id);
    else if (archetype === "teahouse") teahouses.push(building.id);
    else if (archetype === "restaurant") restaurants.push(building.id);
    else if (archetype === "pharmacy") pharmacies.push(building.id);
    else if (archetype === "school") schools.push(building.id);
    else if (archetype === "temple") temples.push(building.id);
  }

  for (const dock of town.docks ?? []) {
    byId.set(dock.id, {
      id: dock.id,
      kind: "dock",
      label: `码头 ${dock.id.replace("dock-", "#")}`,
      position: { x: dock.position.x, z: dock.position.z },
    });
  }

  for (const edge of town.roads.edges) {
    if (edge.streetClass === "market-main" || edge.streetClass === "bridge-approach") marketRoads.push(edge.id);
    if (edge.streetClass === "riverside") riversideRoads.push(edge.id);
    if (byId.has(edge.id)) continue;
    const start = edge.points[0];
    byId.set(edge.id, {
      id: edge.id,
      kind: "road",
      label: edge.label ?? `街巷 ${edge.id}`,
      position: { x: start.x, z: start.z },
    });
  }

  for (const green of town.greenSpaces) {
    parks.push(green.id);
    byId.set(green.id, {
      id: green.id,
      kind: "park",
      label: `绿地 ${green.id.replace("green-", "#")}`,
      position: { x: green.center.x, z: green.center.z },
    });
  }

  return { byId, houses, teahouses, restaurants, pharmacies, marketRoads, riversideRoads, parks, schools, temples };
}

export function locationLabel(index: LocationIndex, id: string): string {
  return index.byId.get(id)?.label ?? id;
}

export function locationPosition(index: LocationIndex, id: string): { x: number; z: number } | undefined {
  return index.byId.get(id)?.position;
}

/** Nearest id by squared 2D distance; ties fall back to id order. */
export function nearestLocation(index: LocationIndex, ids: string[], from: { x: number; z: number }): string | undefined {
  let best: string | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const id of [...ids].sort()) {
    const position = index.byId.get(id)?.position;
    if (!position) continue;
    const distance = (position.x - from.x) ** 2 + (position.z - from.z) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = id;
    }
  }
  return best;
}

export function buildingLocation(building: Building): LocationInfo {
  return {
    id: building.id,
    kind: "building",
    label: building.id,
    position: { x: building.position.x, z: building.position.z },
    archetype: building.historical?.archetype,
  };
}
