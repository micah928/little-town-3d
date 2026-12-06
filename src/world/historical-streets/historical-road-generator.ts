import type { RoadEdge, RoadNetwork, RoadNode } from "../types";
import type { TownConfig } from "../config";
import type { RiverSystem, Bridge } from "../types";
import type { StreetLine, StreetLayout } from "./road-layout";
import { hasBridgeAt } from "./road-layout";
import { corridorZRangeAtX } from "../river/river-geometry";

const ROAD_TYPE = {
  "market-main": "arterial",
  "bridge-approach": "arterial",
  riverside: "collector",
  connector: "collector",
  alley: "local",
} as const;

/**
 * Turn the street plan into a road network. Any road that reaches the water is
 * cut at the bank, so no carriageway is ever drawn across the river.
 */
export function generateHistoricalRoads(
  config: TownConfig,
  river: RiverSystem,
  layout: StreetLayout,
  bridges: Bridge[]
): RoadNetwork {
  const nodes: RoadNode[] = [];
  const edges: RoadEdge[] = [];
  const nodeIndex = new Map<string, string>();

  const key = (x: number, z: number) => `${x.toFixed(2)},${z.toFixed(2)}`;
  const nodeAt = (x: number, z: number, type: RoadNode["type"] = "intersection"): string => {
    const k = key(x, z);
    const existing = nodeIndex.get(k);
    if (existing) return existing;
    const id = `node-${nodes.length.toString().padStart(3, "0")}`;
    nodeIndex.set(k, id);
    nodes.push({ id, position: { x: round(x), z: round(z) }, type });
    return id;
  };

  const minX = -config.width / 2;
  const maxX = config.width / 2;
  const minZ = -config.depth / 2;
  const maxZ = config.depth / 2;

  let seq = 0;
  const addEdge = (points: Array<{ x: number; z: number }>, street: StreetLine) => {
    if (points.length < 2) return;
    const fromNodeId = nodeAt(points[0].x, points[0].z);
    const last = points[points.length - 1];
    const toNodeId = nodeAt(last.x, last.z);
    if (fromNodeId === toNodeId) return;
    edges.push({
      id: `edge-${(seq++).toString().padStart(3, "0")}`,
      fromNodeId,
      toNodeId,
      type: ROAD_TYPE[street.streetClass],
      width: street.width,
      streetClass: street.streetClass,
      points: points.map((p) => ({ x: round(p.x), z: round(p.z) })),
    });
  };

  for (const street of layout.verticals) {
    const x = street.coordinate;
    const bridge = bridges.find((b) => hasBridgeAt([b], x));
    // Without a bridge the road dies at the bank; with one it dies at the
    // abutment, which is exactly where the bridge span picks it up again.
    const gap = bridge
      ? { min: bridge.start.z, max: bridge.end.z }
      : corridorZRangeAtX(river, x, 1.5);

    const stops: number[] = [];
    for (const h of layout.horizontals) stops.push(h.coordinate);
    stops.push(minZ, maxZ);
    if (gap) stops.push(gap.min, gap.max);

    const sorted = [...new Set(stops.map((z) => round(z)))].sort((a, b) => a - b);
    let run: Array<{ x: number; z: number }> = [];

    const inWater = (z: number) => !!gap && z > gap.min + 1e-6 && z < gap.max - 1e-6;
    // The gap endpoints are land, not water. Close the run on the near bank and
    // start a fresh one on the far bank, so no edge spans the corridor itself.
    const gapStartZ = gap ? round(gap.min) : Number.NaN;
    const gapEndZ = gap ? round(gap.max) : Number.NaN;

    for (const z of sorted) {
      if (gap && Math.abs(z - gapStartZ) < 1e-6) {
        run.push({ x, z });
        if (run.length > 1) addEdge(run, street);
        run = [];
        continue;
      }
      if (gap && Math.abs(z - gapEndZ) < 1e-6) {
        run = [{ x, z }];
        continue;
      }
      if (inWater(z)) {
        if (run.length > 1) addEdge(run, street);
        run = [];
        continue;
      }
      if (z === minZ || z === maxZ) nodeAt(x, z, "endpoint");
      run.push({ x, z });
    }
    if (run.length > 1) addEdge(run, street);
  }

  for (const street of layout.horizontals) {
    const z = street.coordinate;
    const stops = [...layout.verticals.map((v) => v.coordinate), minX, maxX];
    const sorted = [...new Set(stops.map((x) => round(x)))].sort((a, b) => a - b);
    const points = sorted.map((x) => ({ x, z }));
    nodeAt(minX, z, "endpoint");
    nodeAt(maxX, z, "endpoint");
    addEdge(points, street);
  }

  // Roads that touch a bridge get the bridge as a connector across the water.
  for (const bridge of bridges) {
    const fromNodeId = nodeAt(bridge.start.x, bridge.start.z, "intersection");
    const toNodeId = nodeAt(bridge.end.x, bridge.end.z, "intersection");
    edges.push({
      id: `edge-${(seq++).toString().padStart(3, "0")}`,
      fromNodeId,
      toNodeId,
      type: "local",
      width: bridge.deckWidth,
      streetClass: "bridge-approach",
      label: bridge.name,
      points: [
        { x: round(bridge.start.x), z: round(bridge.start.z) },
        { x: round(bridge.end.x), z: round(bridge.end.z) },
      ],
    });
  }

  return { nodes, edges };
}

function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}
