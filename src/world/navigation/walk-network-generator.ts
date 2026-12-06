import type { TownWorld, RoadEdge } from "../types";
import type { RiverSystem } from "../types/historical";
import type { WorldPoint2, WorldPoint3 } from "../coordinates";
import type { StreetClass } from "../../data/styles/northern-song/street-config";
import { NORTHERN_SONG_STREETS } from "../../data/styles/northern-song/street-config";
import { riverDistance } from "../river/river-geometry";
import { bridgeDeckHeight } from "../bridges/rainbow-bridge-generator";
import type {
  BuildingEntrance,
  NavigationAssets,
  WalkEdge,
  WalkEdgeKind,
  WalkNetwork,
  WalkNetworkDiagnostics,
  WalkNode,
  WalkNodeType,
  WalkSurface,
} from "./navigation-types";
import { planEntrances, round } from "./entrance-generator";
import { planCourtyardPath } from "./courtyard-path-generator";

const NODE_MERGE = 2; // two nodes within 0.5 m become one
const MERGE_RADIUS = 0.6; // radius merge across neighbouring cells
const WATER_MARGIN = 0.4;
const DECK_SAMPLES = 12;
const BRIDGE_HEAD_REACH = 26;
const ENTRANCE_REACH = 22;
const DOCK_REACH = 20;

type P2 = { x: number; z: number };

interface Polyline {
  edge: RoadEdge;
  points: P2[];
  cumulative: number[];
  length: number;
}

interface Cut {
  s: number;
  point: P2;
}

interface Spur {
  kind: "bridge-head" | "dock" | "entrance" | "plaza";
  position: WorldPoint3;
  width: number;
  surface: WalkSurface;
  edgeKind: WalkEdgeKind;
  nodeType: WalkNodeType;
  targetEdgeId: string;
  s: number;
  projection: P2;
  /** Extra payload for entrances and bridges. */
  buildingId?: string;
  entranceType?: BuildingEntrance["type"];
  direction?: WorldPoint2;
  bridgeIndex?: number;
}

const NODE_RANK: Record<WalkNodeType, number> = {
  intersection: 6,
  bridge: 5,
  plaza: 4,
  riverside: 3,
  entrance: 2,
  courtyard: 2,
  dock: 2,
  street: 1,
  alley: 1,
};

class NetworkBuilder {
  readonly nodes: WalkNode[] = [];
  readonly edges: WalkEdge[] = [];
  private readonly byKey = new Map<string, WalkNode>();
  private readonly cells = new Map<string, WalkNode[]>();

  /**
   * merge false keeps the node distinct even when something else stands within the
   * radius: a yard door and a park node 16 cm apart are different places, and welding
   * them would let a shortcut into the compound through its back wall.
   */
  node(point: WorldPoint3, type: WalkNodeType, layer = 0, merge = true): WalkNode {
    const key = nodeKey(point, layer);
    const existing = merge ? this.byKey.get(key) ?? this.neighbour(point, layer) : undefined;
    if (existing) {
      if (NODE_RANK[type] > NODE_RANK[existing.type]) existing.type = type;
      this.byKey.set(key, existing);
      return existing;
    }
    const node: WalkNode = {
      id: `wn-${String(this.nodes.length).padStart(4, "0")}`,
      position: { x: round(point.x), y: round(point.y), z: round(point.z) },
      type,
      layer,
      connectedEdgeIds: [],
    };
    this.nodes.push(node);
    this.byKey.set(key, node);
    const list = this.cells.get(key) ?? [];
    list.push(node);
    this.cells.set(key, list);
    return node;
  }

  /** Radius merge: cuts and spur projections land millimetres apart, not on the same cell. */
  private neighbour(point: WorldPoint3, layer: number): WalkNode | undefined {
    const cx = Math.round(point.x * NODE_MERGE);
    const cy = Math.round(point.y * NODE_MERGE);
    const cz = Math.round(point.z * NODE_MERGE);
    let best: WalkNode | undefined;
    let bestDistance = MERGE_RADIUS;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = this.cells.get([cx + dx, cy + dy, cz + dz, layer].join("|"));
          if (!list) continue;
          for (const candidate of list) {
            if (Math.abs(candidate.position.y - point.y) > 0.45) continue;
            const distance = Math.hypot(candidate.position.x - point.x, candidate.position.z - point.z);
            if (distance <= bestDistance) {
              bestDistance = distance;
              best = candidate;
            }
          }
        }
      }
    }
    return best;
  }

  edge(
    a: WalkNode,
    b: WalkNode,
    points: WorldPoint3[],
    spec: {
      kind: WalkEdgeKind;
      width: number;
      surface: WalkSurface;
      costFactor: number;
      streetClass?: StreetClass;
      accessible?: boolean;
    },
  ): WalkEdge | null {
    if (a.id === b.id || points.length < 2) return null;
    // Node merging can move an endpoint by up to MERGE_RADIUS, so the polyline is
    // re-anchored on the node positions; otherwise paths and edges disagree by a
    // fraction of a metre and distance math drifts.
    const anchored = points.map((point) => ({ ...point }));
    anchored[0] = { x: a.position.x, y: a.position.y, z: a.position.z };
    anchored[anchored.length - 1] = { x: b.position.x, y: b.position.y, z: b.position.z };
    const length = polylineLength(anchored);
    if (length < 0.2) return null;
    const edge: WalkEdge = {
      id: `we-${String(this.edges.length).padStart(4, "0")}`,
      fromNodeId: a.id,
      toNodeId: b.id,
      points: anchored.map((p) => ({ x: round(p.x), y: round(p.y), z: round(p.z) })),
      width: round(spec.width, 2),
      length: round(length, 3),
      kind: spec.kind,
      surface: spec.surface,
      accessible: spec.accessible ?? true,
      costFactor: spec.costFactor,
      streetClass: spec.streetClass,
    };
    this.edges.push(edge);
    a.connectedEdgeIds.push(edge.id);
    b.connectedEdgeIds.push(edge.id);
    return edge;
  }
}

function nodeKey(p: WorldPoint3, layer: number): string {
  return [Math.round(p.x * NODE_MERGE), Math.round(p.y * NODE_MERGE), Math.round(p.z * NODE_MERGE), layer].join("|");
}

function polylineLength(points: WorldPoint3[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance3(points[i - 1], points[i]);
  return total;
}

function distance3(a: WorldPoint3, b: WorldPoint3): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

function buildPolyline(edge: RoadEdge): Polyline {
  const points = edge.points.map((p) => ({ x: p.x, z: p.z }));
  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  }
  return { edge, points, cumulative, length: cumulative[cumulative.length - 1] ?? 0 };
}

/** Minimum distance from a polyline to the river centre line (water body test). */
function minRiverDistance(poly: Polyline, river: RiverSystem): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < poly.points.length; i++) {
    const steps = Math.max(2, Math.ceil(Math.hypot(
      poly.points[i].x - poly.points[i - 1].x,
      poly.points[i].z - poly.points[i - 1].z,
    ) / 2));
    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      const x = poly.points[i - 1].x + (poly.points[i].x - poly.points[i - 1].x) * t;
      const z = poly.points[i - 1].z + (poly.points[i].z - poly.points[i - 1].z) * t;
      const distance = riverDistance(river, { x, z });
      if (distance < best) best = distance;
    }
  }
  return best;
}

function segIntersection(a1: P2, a2: P2, b1: P2, b2: P2): { t: number; u: number; point: P2 } | null {
  const rx = a2.x - a1.x;
  const rz = a2.z - a1.z;
  const sx = b2.x - b1.x;
  const sz = b2.z - b1.z;
  const denominator = rx * sz - rz * sx;
  if (Math.abs(denominator) < 1e-9) return null;
  const t = ((b1.x - a1.x) * sz - (b1.z - a1.z) * sx) / denominator;
  const u = ((b1.x - a1.x) * rz - (b1.z - a1.z) * rx) / denominator;
  if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) return null;
  return { t, u, point: { x: a1.x + rx * t, z: a1.z + rz * t } };
}

function projectionOn(poly: Polyline, p: P2): { s: number; point: P2; distance: number } {
  let best = { s: 0, point: poly.points[0], distance: Number.POSITIVE_INFINITY };
  for (let i = 1; i < poly.points.length; i++) {
    const ax = poly.points[i - 1].x;
    const az = poly.points[i - 1].z;
    const bx = poly.points[i].x;
    const bz = poly.points[i].z;
    const dx = bx - ax;
    const dz = bz - az;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq < 1e-9 ? 0 : Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.z - az) * dz) / lengthSq));
    const point = { x: ax + dx * t, z: az + dz * t };
    const distance = Math.hypot(p.x - point.x, p.z - point.z);
    if (distance < best.distance) {
      best = { s: poly.cumulative[i - 1] + Math.sqrt(lengthSq) * t, point, distance };
    }
  }
  return best;
}

function streetKind(edge: RoadEdge): WalkEdgeKind {
  if (edge.streetClass === "alley") return "alley";
  if (edge.streetClass === "riverside") return "riverside";
  if (edge.type === "local") return "alley";
  return "street";
}

function streetNodeType(kind: WalkEdgeKind): WalkNodeType {
  return kind === "alley" ? "alley" : kind === "riverside" ? "riverside" : "street";
}

function streetWidth(edge: RoadEdge): number {
  if (edge.streetClass) return NORTHERN_SONG_STREETS[edge.streetClass].width;
  return Math.max(2.4, edge.width - 1.2);
}

function streetSurface(kind: WalkEdgeKind, edge: RoadEdge): WalkSurface {
  if (edge.type === "arterial" || edge.streetClass === "market-main") return "stone";
  if (kind === "alley") return "earth";
  if (kind === "riverside") return "brick";
  return edge.streetClass === "bridge-approach" ? "stone" : "earth";
}

function costFor(kind: WalkEdgeKind): number {
  switch (kind) {
    case "alley":
      return 1.15;
    case "riverside":
      return 1.05;
    case "bridge":
      return 1.1;
    case "entrance-connector":
      return 1.3;
    case "dock-connector":
      return 1.2;
    default:
      return 1;
  }
}

export function buildWalkNetwork(town: TownWorld): NavigationAssets {
  const river = town.river;
  const bridges = town.bridges ?? [];
  const docks = town.docks ?? [];
  const builder = new NetworkBuilder();

  const polylines: Polyline[] = [];
  const cuts = new Map<string, Cut[]>();

  for (const edge of town.roads.edges) {
    const poly = buildPolyline(edge);
    if (poly.length < 0.5) continue;
    if (river && minRiverDistance(poly, river) <= river.width / 2 + 0.1) continue;
    polylines.push(poly);
    cuts.set(edge.id, []);
  }
  const byId = new Map(polylines.map((poly) => [poly.edge.id, poly] as const));

  // Street crossings: both polylines are cut so the shared point becomes one node.
  for (let i = 0; i < polylines.length; i++) {
    for (let j = i + 1; j < polylines.length; j++) {
      const a = polylines[i];
      const b = polylines[j];
      for (let ai = 1; ai < a.points.length; ai++) {
        for (let bi = 1; bi < b.points.length; bi++) {
          const hit = segIntersection(a.points[ai - 1], a.points[ai], b.points[bi - 1], b.points[bi]);
          if (!hit) continue;
          const sa = a.cumulative[ai - 1] + Math.hypot(a.points[ai].x - a.points[ai - 1].x, a.points[ai].z - a.points[ai - 1].z) * hit.t;
          const sb = b.cumulative[bi - 1] + Math.hypot(b.points[bi].x - b.points[bi - 1].x, b.points[bi].z - b.points[bi - 1].z) * hit.u;
          cuts.get(a.edge.id)?.push({ s: sa, point: hit.point });
          cuts.get(b.edge.id)?.push({ s: sb, point: hit.point });
        }
      }
    }
  }

  const nearestEdgeFor = (p: P2, reach: number): { poly: Polyline; s: number; point: P2; distance: number } | null => {
    let best: { poly: Polyline; s: number; point: P2; distance: number } | null = null;
    for (const poly of polylines) {
      const hit = projectionOn(poly, p);
      if (hit.distance > reach) continue;
      if (!best || hit.distance < best.distance) best = { poly, ...hit };
    }
    return best;
  };

  const spurs: Spur[] = [];

  bridges.forEach((bridge, index) => {
    for (const end of [bridge.start, bridge.end]) {
      const hit = nearestEdgeFor(end, BRIDGE_HEAD_REACH);
      if (!hit) continue;
      cuts.get(hit.poly.edge.id)?.push({ s: hit.s, point: hit.point });
      spurs.push({
        kind: "bridge-head",
        position: { x: end.x, y: bridgeDeckHeight(bridge, 0), z: end.z },
        width: Math.min(6, Math.max(2.4, bridge.deckWidth - 2.4)),
        surface: "stone",
        edgeKind: "plaza",
        nodeType: "plaza",
        targetEdgeId: hit.poly.edge.id,
        s: hit.s,
        projection: hit.point,
        bridgeIndex: index,
      });
    }
  });

  for (const dock of docks) {
    const hit = nearestEdgeFor(dock.position, DOCK_REACH);
    if (!hit) continue;
    cuts.get(hit.poly.edge.id)?.push({ s: hit.s, point: hit.point });
    spurs.push({
      kind: "dock",
      position: { x: dock.position.x, y: 0, z: dock.position.z },
      width: 2.6,
      surface: "boardwalk",
      edgeKind: "dock-connector",
      nodeType: "dock",
      targetEdgeId: hit.poly.edge.id,
      s: hit.s,
      projection: hit.point,
    });
  }

  for (const entrance of planEntrances(town)) {
    const hit = nearestEdgeFor(entrance.position, ENTRANCE_REACH);
    if (!hit) continue;
    cuts.get(hit.poly.edge.id)?.push({ s: hit.s, point: hit.point });
    spurs.push({
      kind: "entrance",
      position: entrance.position,
      width: 1.8,
      surface: "earth",
      edgeKind: "entrance-connector",
      nodeType: "entrance",
      targetEdgeId: hit.poly.edge.id,
      s: hit.s,
      projection: hit.point,
      buildingId: entrance.buildingId,
      entranceType: entrance.type,
      direction: entrance.direction,
    });
  }

  for (const green of town.greenSpaces) {
    const hit = nearestEdgeFor(green.center, ENTRANCE_REACH);
    if (!hit) continue;
    cuts.get(hit.poly.edge.id)?.push({ s: hit.s, point: hit.point });
    spurs.push({
      kind: "plaza",
      position: { x: green.center.x, y: 0, z: green.center.z },
      width: 3.2,
      surface: "earth",
      edgeKind: "plaza",
      nodeType: "plaza",
      targetEdgeId: hit.poly.edge.id,
      s: hit.s,
      projection: hit.point,
    });
  }

  // Street sub-edges, split at every crossing / spur projection.
  for (const poly of polylines) {
    const edgeCuts = (cuts.get(poly.edge.id) ?? [])
      .map((cut) => ({ s: Math.min(poly.length, Math.max(0, cut.s)), point: cut.point }))
      .sort((a, b) => a.s - b.s);
    const breaks: Cut[] = [{ s: 0, point: poly.points[0] }];
    for (const cut of edgeCuts) {
      const previous = breaks[breaks.length - 1];
      if (cut.s - previous.s < 0.45) continue;
      if (poly.length - cut.s < 0.45) continue;
      breaks.push(cut);
    }
    breaks.push({ s: poly.length, point: poly.points[poly.points.length - 1] });

    const kind = streetKind(poly.edge);
    const width = streetWidth(poly.edge);
    const surface = streetSurface(kind, poly.edge);
    for (let i = 1; i < breaks.length; i++) {
      const from = breaks[i - 1];
      const to = breaks[i];
      const between = poly.points.filter((_, index) => {
        const s = poly.cumulative[index];
        return s > from.s + 0.4 && s < to.s - 0.4;
      });
      const points: WorldPoint3[] = [from.point, ...between, to.point].map((p) => ({ x: p.x, y: 0, z: p.z }));
      builder.edge(builder.node(points[0], streetNodeType(kind)), builder.node(points[points.length - 1], streetNodeType(kind)), points, {
        kind,
        width,
        surface,
        costFactor: costFor(kind),
        streetClass: poly.edge.streetClass,
      });
    }
  }

  // Spur connectors: gate/dock/plaza -> street, bridge head -> street.
  const entranceNodes = new Map<string, WalkNode>();

  for (const spur of spurs) {
    const target = byId.get(spur.targetEdgeId);
    if (!target) continue;
    const projectionY = 0;
    const gateNode = builder.node(spur.position, spur.nodeType);
    const streetNode = builder.node({ x: spur.projection.x, y: projectionY, z: spur.projection.z }, "street");
    builder.edge(gateNode, streetNode, [spur.position, { x: spur.projection.x, y: projectionY, z: spur.projection.z }], {
      kind: spur.edgeKind,
      width: spur.width,
      surface: spur.surface,
      costFactor: costFor(spur.edgeKind),
    });
    if (spur.kind === "entrance" && spur.buildingId) entranceNodes.set(spur.buildingId, gateNode);
  }

  // Courtyard interiors: the street gate opens into the yard, the yard reaches the hall doors.
  for (const building of town.buildings) {
    if (!building.historical?.compound) continue;
    const streetNode = entranceNodes.get(building.id);
    if (!streetNode) continue;
    const path = planCourtyardPath(building);
    if (!path) continue;
    const nodes = new Map<string, WalkNode>();
    for (const entry of path.nodes) {
      const type: WalkNodeType = entry.type === "court" ? "courtyard" : "entrance";
      nodes.set(entry.key, builder.node({ x: entry.x, y: 0, z: entry.z }, type, 0, false));
    }
    for (const link of path.edges) {
      const from = nodes.get(link.from);
      const to = nodes.get(link.to);
      if (!from || !to) continue;
      builder.edge(from, to, link.points.map((point) => ({ x: point.x, y: 0, z: point.z })), {
        kind: "courtyard",
        width: link.width,
        surface: "brick",
        costFactor: 1.05,
      });
    }
    const gateNode = nodes.get("gate");
    if (!gateNode) continue;
    builder.edge(streetNode, gateNode, [streetNode.position, gateNode.position], {
      kind: "entrance-connector",
      width: 1.8,
      surface: "earth",
      costFactor: costFor("entrance-connector"),
    });
  }

  // Bridge decks: sampled arch points from abutment to abutment.
  bridges.forEach((bridge, index) => {
    const ends = spurs.filter((spur) => spur.kind === "bridge-head" && spur.bridgeIndex === index);
    if (ends.length !== 2) return;
    const startNode = builder.node(ends[0].position, "bridge");
    const endNode = builder.node(ends[1].position, "bridge");
    const points: WorldPoint3[] = [];
    for (let step = 0; step <= DECK_SAMPLES; step++) {
      const t = step / DECK_SAMPLES;
      points.push({
        x: bridge.start.x + (bridge.end.x - bridge.start.x) * t,
        y: bridgeDeckHeight(bridge, t),
        z: bridge.start.z + (bridge.end.z - bridge.start.z) * t,
      });
    }
    builder.edge(startNode, endNode, points, {
      kind: "bridge",
      width: Math.min(6, Math.max(4, bridge.deckWidth - 3)),
      surface: "wood",
      costFactor: costFor("bridge"),
    });
  });

  const network: WalkNetwork = {
    version: `${town.seed}:walk:${builder.nodes.length}:${builder.edges.length}`,
    nodes: builder.nodes,
    edges: builder.edges,
  };

  const entrances: BuildingEntrance[] = [];
  for (const [buildingId, node] of [...entranceNodes.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const seed = planEntrances(town).find((entry) => entry.buildingId === buildingId);
    if (!seed) continue;
    entrances.push({
      id: `ent-${buildingId}`,
      buildingId,
      position: seed.position,
      direction: seed.direction,
      connectedWalkNodeId: node.id,
      type: seed.type,
    });
  }

  const diagnostics = diagnose(network, town, entrances);
  return { network, entrances, diagnostics };
}

function diagnose(network: WalkNetwork, town: TownWorld, entrances: BuildingEntrance[]): WalkNetworkDiagnostics {
  const river = town.river;
  const isolatedNodeIds = network.nodes.filter((node) => node.connectedEdgeIds.length === 0).map((node) => node.id);
  const riverCrossingEdgeIds: string[] = [];
  if (river) {
    for (const edge of network.edges) {
      if (edge.kind === "bridge") continue;
      let dips = false;
      for (let i = 1; i < edge.points.length && !dips; i++) {
        const a = edge.points[i - 1];
        const b = edge.points[i];
        const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
        for (let step = 0; step <= steps; step++) {
          const t = step / steps;
          const x = a.x + (b.x - a.x) * t;
          const z = a.z + (b.z - a.z) * t;
          if (riverDistance(river, { x, z }) < river.width / 2 - WATER_MARGIN) {
            dips = true;
            break;
          }
        }
      }
      if (dips) riverCrossingEdgeIds.push(edge.id);
    }
  }
  const connected = new Set(entrances.map((entrance) => entrance.buildingId));
  const unconnectedBuildingIds = town.buildings
    .filter((building) => !connected.has(building.id))
    .map((building) => building.id)
    .sort();
  return {
    nodeCount: network.nodes.length,
    edgeCount: network.edges.length,
    entranceCount: entrances.length,
    connectorCount: network.edges.filter((edge) => edge.kind === "entrance-connector" || edge.kind === "dock-connector" || edge.kind === "plaza").length,
    bridgeEdgeCount: network.edges.filter((edge) => edge.kind === "bridge").length,
    riversideEdgeCount: network.edges.filter((edge) => edge.kind === "riverside").length,
    isolatedNodeIds,
    unconnectedBuildingIds,
    riverCrossingEdgeIds,
  };
}
