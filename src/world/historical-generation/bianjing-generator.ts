import type { Bridge, GreenSpace, TownProp, TownWorld } from "../types";
import type { TownConfig } from "../config";
import { BIANJING_RIVER } from "../../data/styles/northern-song/river-config";
import { BIANJING_LAYOUT, NORTHERN_SONG_STREETS } from "../../data/styles/northern-song/street-config";
import { generateRiver } from "../river/river-generator";
import { generateRiverBanks } from "../river/river-bank-generator";
import { generateBridges, type BridgeSpec } from "../bridges/rainbow-bridge-generator";
import { buildStreetLayout } from "../historical-streets/road-layout";
import { generateHistoricalRoads } from "../historical-streets/historical-road-generator";
import { generateHistoricalBlocks } from "../historical-streets/historical-block-generator";
import { generateHistoricalParcels } from "../historical-streets/historical-parcel-generator";
import { generateHistoricalBuildings } from "../historical-buildings/historical-building-generator";
import { generateStorefronts } from "../commerce/streetfront-generator";
import { buildPropAvoidance, generateHistoricalProps, relieveDoorCorridors } from "../historical-props/street-prop-generator";
import { buildFrontagePlan } from "../riverfront/frontage-generator";
import type { FrontageRowLot } from "../riverfront/frontage-types";

/**
 * Full Stage 2.5 pipeline: river first, then the streets that answer it, then
 * blocks, parcels, buildings and finally what people put on the ground.
 *
 * Every stage is seeded from the town seed with its own namespace, so a style
 * change never disturbs the town plan and vice versa.
 */
export function generateBianjingTown(config: TownConfig): TownWorld {
  const bounds = {
    minX: -config.width / 2,
    maxX: config.width / 2,
    minZ: -config.depth / 2,
    maxZ: config.depth / 2,
  };

  const river = generateRiver(config, BIANJING_RIVER);
  const streetLayout = buildStreetLayout(config, river, BIANJING_LAYOUT);

  // A bridge foot has to land on a real street centre-line: vertical streets
  // jitter up to ±0.9 m off their nominal coordinate, while `hasBridgeAt` only
  // tolerates 1.5 m and the walk nodes must coincide exactly, so each bridge
  // snaps to the nearest street of the layout it was written against.
  const streetAt = (nominal: number): number => {
    let best = nominal;
    let bestGap = Number.POSITIVE_INFINITY;
    for (const vertical of streetLayout.verticals) {
      const gap = Math.abs(vertical.coordinate - nominal);
      if (gap < bestGap) {
        bestGap = gap;
        best = vertical.coordinate;
      }
    }
    return bestGap <= 2 ? best : nominal;
  };

  // 虹桥 sits on the wide market street, with one plain timber bridge each side:
  // 西便桥 two blocks west of it (−86), 东便桥 two blocks east (+94). A 9 m deck
  // belongs on the 14.4 m market street, not on a 4 m alley.
  const bridgeSpecs: BridgeSpec[] = [
    { id: "bridge-west", name: "西便桥", type: "flat", x: streetAt(-86), roadId: "edge-west-bridge", deckWidth: 6 },
    { id: "bridge-rainbow", name: "虹桥", type: "rainbow", x: streetAt(26), roadId: "edge-bridge", deckWidth: 9 },
    { id: "bridge-east", name: "东便桥", type: "flat", x: streetAt(94), roadId: "edge-east-bridge", deckWidth: 6 },
  ];
  const bridges: Bridge[] = generateBridges(river, bridgeSpecs);

  const roads = generateHistoricalRoads(config, river, streetLayout, bridges);
  const planned = generateHistoricalBlocks(config, river, streetLayout, roads, bridges, BIANJING_LAYOUT);
  const blocks = planned.map((p) => p.block);

  const parcelsWithFrontage = generateHistoricalParcels(config, planned, roads, bridges);
  const parcels = parcelsWithFrontage.map((p) => p.parcel);
  // A Stage 7 city houses a thousand people, so it builds every frontage lot
  // instead of stopping at the Stage 6 ceiling of 76 buildings.
  const budget = config.population ? { total: parcelsWithFrontage.length } : undefined;
  const buildings = generateHistoricalBuildings(config, parcelsWithFrontage, undefined, budget);
  const { shops, props: shopProps } = generateStorefronts(config, buildings, roads);
  // 树木避让在落位期就判定：树冠不压实心体（建筑本体 + 组团院墙），树心不进门口净空。
  const avoidance = buildPropAvoidance(buildings);
  const streetProps = generateHistoricalProps(config, roads, blocks, river, avoidance);
  const { docks, props: bankProps } = generateRiverBanks(config, river, BIANJING_RIVER);

  const docksWithAccess = docks.map((dock) => {
    const road = nearestRoad(roads.edges, dock.position.x, dock.position.z);
    return { ...dock, accessRoadId: road?.id };
  });

  // The bank is measured once the row stands: which stretches are shopfronts,
  // which are legal openings (bridge feet, dock passages), and where the wall
  // genuinely breaks. This also hands each shop its gallery depth.
  const frontageLots: FrontageRowLot[] = parcelsWithFrontage
    .filter((entry) => entry.riverfront)
    .map((entry) => {
      const xs = entry.parcel.polygon.map((point) => point.x);
      return {
        parcelId: entry.parcel.id,
        startX: Math.min(...xs),
        endX: Math.max(...xs),
        centerZ: entry.parcel.center.z,
      };
    });
  const frontage = buildFrontagePlan({ buildings, lots: frontageLots, docks: docksWithAccess, bridges, roads, river });

  const bridgeheadPoles = generateBridgeheadPoles(bridges, NORTHERN_SONG_STREETS["bridge-approach"].width);

  const greenSpaces: GreenSpace[] = blocks
    .filter((b) => b.zone === "park")
    .map((b) => ({ id: `green-${b.id}`, kind: "park" as const, polygon: b.polygon, center: b.center, area: b.area }));

  // Compound landmarks replace the trees that the park or street grid had
  // already put on their lot; nothing may grow through a courtyard wall.
  // 门口净空里的小件横向挪出门洞走廊：只挪位、不删件，道具 id 与数量都不变。
  const props: TownProp[] = relieveDoorCorridors(
    [...streetProps, ...shopProps, ...bankProps, ...bridgeheadPoles].filter(
      (prop) => !insideLandmarkLot(prop.position, buildings)
    ),
    avoidance,
    (x, z) => Math.abs(x) <= bounds.maxX - 0.8 && Math.abs(z) <= bounds.maxZ - 0.8
  );

  return {
    id: config.seed,
    seed: config.seed,
    config,
    bounds,
    roads,
    blocks,
    parcels,
    buildings,
    greenSpaces,
    props,
    stylePreset: "northern-song-bianjing",
    river: { ...river, docks: docksWithAccess.map((d) => d.id), bridges: bridges.map((b) => b.id) },
    bridges,
    docks: docksWithAccess,
    shops,
    frontage,
  };
}

const LANDMARK_ARCHETYPES = new Set(["courtyard-mansion", "yamen", "school", "temple"]);

function insideLandmarkLot(position: { x: number; z: number }, buildings: TownWorld["buildings"]): boolean {
  for (const building of buildings) {
    const archetype = building.historical?.archetype;
    if (!archetype || !LANDMARK_ARCHETYPES.has(archetype)) continue;
    const dx = position.x - building.position.x;
    const dz = position.z - building.position.z;
    const cos = Math.cos(building.rotation);
    const sin = Math.sin(building.rotation);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    if (Math.abs(localX) <= building.width / 2 + 0.8 && Math.abs(localZ) <= building.depth / 2 + 0.8) {
      return true;
    }
  }
  return false;
}

function nearestRoad(
  edges: Array<{ id: string; points: Array<{ x: number; z: number }> }>,
  x: number,
  z: number
): { id: string } | null {
  let best: { id: string; d: number } | null = null;
  for (const edge of edges) {
    for (const p of edge.points) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (!best || d < best.d) best = { id: edge.id, d };
    }
  }
  return best ? { id: best.id } : null;
}

/** Flagpoles on all four bridge feet, the way a market street marked its gate. */
function generateBridgeheadPoles(bridges: Bridge[], streetWidth: number): TownProp[] {
  const poles: TownProp[] = [];
  let seq = 0;
  for (const bridge of bridges) {
    if (!bridge.landmark) continue;
    for (const anchor of [bridge.start, bridge.end]) {
      for (const side of [-1, 1]) {
        const dx = (bridge.deckWidth / 2 + streetWidth * 0.35) * side;
        poles.push({
          id: `pole-${(seq++).toString().padStart(2, "0")}`,
          kind: "signpost",
          position: { x: round(anchor.x + dx, 3), y: 0, z: round(anchor.z + (anchor === bridge.start ? -2 : 2), 3) },
          rotation: bridge.rotation,
          scale: 2.4,
          variant: 1,
        });
      }
    }
  }
  return poles;
}

function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
