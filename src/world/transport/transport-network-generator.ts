import type { NavigationAssets, WalkEdge, WalkNode } from "../navigation/navigation-types";
import type { TownWorld } from "../types";
import type { WorldPoint3 } from "../coordinates";
import { riverDistance } from "../river/river-geometry";
import { restrictionsFor } from "./vehicle-restrictions";
import {
  type LoadingZone,
  type TransportAssets,
  type TransportDiagnostics,
  type TransportEdge,
  type TransportEdgeKind,
  type TransportNetwork,
  type TransportNode,
  type TransportNodeType,
} from "./transport-types";

/** Pedestrian-only connectors never become vehicle edges. */
const SKIPPED_KINDS = new Set(["entrance-connector", "courtyard"]);

const KIND_MAP: Record<string, TransportEdgeKind> = {
  street: "street",
  alley: "alley",
  riverside: "riverside",
  bridge: "bridge",
  plaza: "plaza",
  "dock-connector": "loading-zone",
};

/** Maximum number of shop loading bays; keeps the graph small and deterministic. */
const MAX_SHOP_ZONES = 28;
const SHOP_REACH = 8;
const WAREHOUSE_REACH = 12;
const DOCK_REACH = 3;
const RIVER_SAMPLE = 2;

interface EdgeDraft {
  fromNodeId: string;
  toNodeId: string;
  points: WorldPoint3[];
  width: number;
  length: number;
  kind: TransportEdgeKind;
  surface: TransportEdge["surface"];
  streetClass?: string;
  bridgeId?: string;
}

interface NodeDraft {
  id: string;
  position: WorldPoint3;
  edges: Set<string>;
  walkType?: WalkNode["type"];
}

interface Projection {
  point: WorldPoint3;
  distance: number;
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function projectOnEdge(edge: EdgeDraft, point: WorldPoint3): Projection {
  let best: Projection = { point: { ...edge.points[0]! }, distance: Number.POSITIVE_INFINITY };
  for (let i = 1; i < edge.points.length; i += 1) {
    const a = edge.points[i - 1]!;
    const b = edge.points[i]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSq = dx * dx + dz * dz;
    if (lengthSq < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSq));
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const ay = a.y;
    const by = b.y;
    const y = ay + (by - ay) * t;
    const distance = Math.hypot(point.x - px, point.z - pz);
    if (distance < best.distance) best = { point: { x: round(px), y: round(y), z: round(pz) }, distance: round(distance, 2) };
  }
  return best;
}

function isMarketEdge(edge: EdgeDraft): boolean {
  return edge.streetClass === "market-main" || edge.streetClass === "bridge-approach";
}

function nodeTypeFor(draft: NodeDraft, adjacency: EdgeDraft[]): TransportNodeType {
  if (draft.walkType === "dock") return "dock";
  if (draft.walkType === "bridge") return "bridge";
  if (adjacency.some(isMarketEdge)) return "market";
  if (draft.walkType === "intersection") return "intersection";
  return "street";
}

function bridgeFor(town: TownWorld, edge: EdgeDraft): string | undefined {
  if (edge.kind !== "bridge" || !town.bridges) return undefined;
  const mid = edge.points[Math.floor(edge.points.length / 2)] ?? edge.points[0]!;
  let bestId: string | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const bridge of town.bridges) {
    const distance = Math.hypot(bridge.center.x - mid.x, bridge.center.z - mid.z);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestId = bridge.id;
    }
  }
  return bestDistance <= 8 ? bestId : undefined;
}

/**
 * Adapts the finished pedestrian network into a vehicle network: the same
 * streets, quays and bridge decks, minus everything only a person can use.
 */
export function buildTransportNetwork(town: TownWorld, walk: NavigationAssets): TransportAssets {
  const walkNodeById = new Map<string, WalkNode>();
  for (const node of walk.network.nodes) walkNodeById.set(node.id, node);

  const nodeDrafts = new Map<string, NodeDraft>();
  const edgeDrafts: EdgeDraft[] = [];

  const ensureNode = (walkNode: WalkNode): NodeDraft => {
    const existing = nodeDrafts.get(walkNode.id);
    if (existing) return existing;
    const draft: NodeDraft = {
      id: walkNode.id,
      position: { ...walkNode.position },
      edges: new Set<string>(),
      walkType: walkNode.type,
    };
    nodeDrafts.set(walkNode.id, draft);
    return draft;
  };

  for (const node of walk.network.nodes) ensureNode(node);

  const draftFromWalkEdge = (edge: WalkEdge): EdgeDraft | null => {
    const kind = KIND_MAP[edge.kind];
    if (!kind || SKIPPED_KINDS.has(edge.kind)) return null;
    const from = walkNodeById.get(edge.fromNodeId);
    const to = walkNodeById.get(edge.toNodeId);
    if (!from || !to) return null;
    ensureNode(from);
    ensureNode(to);
    const surface: TransportEdge["surface"] =
      kind === "bridge" ? "wood" : kind === "plaza" ? "stone" : edge.kind === "street" && edge.surface === "stone" ? "stone" : "earth";
    const draft: EdgeDraft = {
      fromNodeId: edge.fromNodeId,
      toNodeId: edge.toNodeId,
      points: edge.points.map((p) => ({ x: round(p.x), y: round(p.y), z: round(p.z) })),
      width: round(edge.width, 2),
      length: round(edge.length),
      kind,
      surface,
      ...(edge.streetClass ? { streetClass: edge.streetClass } : {}),
    };
    const bridgeId = bridgeFor(town, draft);
    if (bridgeId) draft.bridgeId = bridgeId;
    edgeDrafts.push(draft);
    return draft;
  };

  for (const edge of walk.network.edges) draftFromWalkEdge(edge);

  const zones: LoadingZone[] = [];
  const zoneOwnerIds = new Set<string>();

  const addZone = (
    ownerId: string,
    ownerKind: LoadingZone["ownerKind"],
    label: string,
    nodeId: string,
    position: WorldPoint3,
  ): void => {
    if (zoneOwnerIds.has(ownerId)) return;
    zoneOwnerIds.add(ownerId);
    zones.push({
      id: "tz-" + String(zones.length).padStart(4, "0"),
      nodeId,
      ownerId,
      ownerKind,
      label,
      position: { x: round(position.x), y: round(position.y), z: round(position.z) },
    });
  };

  const dockNodes = [...nodeDrafts.values()].filter((node) => node.walkType === "dock");
  const docks = [...(town.docks ?? [])].sort((a, b) => a.id.localeCompare(b.id));
  for (const dock of docks) {
    let best: NodeDraft | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const node of dockNodes) {
      const distance = Math.hypot(node.position.x - dock.position.x, node.position.z - dock.position.z);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = node;
      }
    }
    if (!best || bestDistance > DOCK_REACH + dock.width) continue;
    addZone(dock.id, "dock", `码头 ${dock.id}`, best.id, best.position);
  }

  const attachZone = (ownerId: string, ownerKind: LoadingZone["ownerKind"], label: string, point: WorldPoint3, reach: number): void => {
    if (zoneOwnerIds.has(ownerId)) return;
    let bestEdge: EdgeDraft | null = null;
    let best: Projection | null = null;
    for (const edge of edgeDrafts) {
      if (edge.kind === "loading-zone") continue;
      const projection = projectOnEdge(edge, point);
      if (projection.distance <= reach && (!best || projection.distance < best.distance)) {
        best = projection;
        bestEdge = edge;
      }
    }
    if (!bestEdge || !best) return;
    const nodeId = `tz-node-${ownerId}`;
    // Shop yards are tight (small carts only); dock and warehouse yards are
    // wide enough for ox carts and camel caravans to turn around.
    const spurWidth = ownerKind === "shop" ? 3.2 : 6;
    const zoneNode: NodeDraft = { id: nodeId, position: { ...best.point }, edges: new Set<string>() };
    nodeDrafts.set(nodeId, zoneNode);
    edgeDrafts.push({
      fromNodeId: nodeId,
      toNodeId: bestEdge.fromNodeId,
      points: [{ ...zoneNode.position }, { ...nodeDrafts.get(bestEdge.fromNodeId)!.position }],
      width: spurWidth,
      length: round(Math.hypot(
        zoneNode.position.x - nodeDrafts.get(bestEdge.fromNodeId)!.position.x,
        zoneNode.position.z - nodeDrafts.get(bestEdge.fromNodeId)!.position.z,
      )),
      kind: "loading-zone",
      surface: "earth",
    });
    addZone(ownerId, ownerKind, label, nodeId, zoneNode.position);
  };

  const warehouses = town.buildings
    .filter((building) => building.historical?.archetype === "warehouse")
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const building of warehouses) {
    attachZone(building.id, "warehouse", `货栈 ${building.id}`, building.entrance, WAREHOUSE_REACH);
  }

  const stables = town.buildings
    .filter((building) => building.historical?.compound?.parts.some((part) => part.role === "stable" || part.role === "stable-yard"))
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const building of stables) {
    // A walled compound has no cart lane inside it: the stable opens onto the yard,
    // and the yard opens through the gate, so the cart stands on the street outside.
    attachZone(building.id, "stable", `车马院 ${building.id}`, building.entrance, WAREHOUSE_REACH);
  }

  const shops = [...(town.shops ?? [])].sort((a, b) => a.id.localeCompare(b.id));
  let shopZones = 0;
  for (const shop of shops) {
    if (shopZones >= MAX_SHOP_ZONES) break;
    const before = zones.length;
    attachZone(shop.buildingId, "shop", shop.mark, shop.entrance, SHOP_REACH);
    if (zones.length > before) shopZones += 1;
  }

  const edges: TransportEdge[] = [];
  edgeDrafts.forEach((draft, index) => {
    const id = "te-" + String(index).padStart(4, "0");
    const restriction = restrictionsFor({
      width: draft.width,
      kind: draft.kind,
      ...(draft.streetClass ? { streetClass: draft.streetClass } : {}),
    });
    const edge: TransportEdge = {
      id,
      fromNodeId: draft.fromNodeId,
      toNodeId: draft.toNodeId,
      points: draft.points,
      width: draft.width,
      length: draft.length,
      surface: draft.surface,
      kind: draft.kind,
      allowedVehicleTypes: restriction.allowedVehicleTypes,
      maxVehicleWidth: restriction.maxVehicleWidth,
      maxVehicleLength: restriction.maxVehicleLength,
      maxSpeed: restriction.maxSpeed,
      isNarrow: restriction.isNarrow,
      costFactor: restriction.costFactor,
      ...(draft.streetClass ? { streetClass: draft.streetClass } : {}),
      ...(draft.bridgeId ? { bridgeId: draft.bridgeId } : {}),
    };
    edges.push(edge);
    nodeDrafts.get(draft.fromNodeId)?.edges.add(id);
    nodeDrafts.get(draft.toNodeId)?.edges.add(id);
  });

  const adjacencyByNode = new Map<string, EdgeDraft[]>();
  for (const draft of edgeDrafts) {
    for (const nodeId of [draft.fromNodeId, draft.toNodeId]) {
      const list = adjacencyByNode.get(nodeId) ?? [];
      list.push(draft);
      adjacencyByNode.set(nodeId, list);
    }
  }

  const nodes: TransportNode[] = [...nodeDrafts.values()]
    .filter((draft) => draft.edges.size > 0)
    .map((draft) => ({
      id: draft.id,
      position: draft.position,
      type: nodeTypeFor(draft, adjacencyByNode.get(draft.id) ?? []),
      connectedEdgeIds: [...draft.edges].sort(),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const network: TransportNetwork = {
    version: `${walk.network.version}:transport:${nodes.length}:${edges.length}`,
    nodes,
    edges,
    loadingZones: zones,
  };

  return { network, diagnostics: diagnoseTransport(network, town) };
}

export function diagnoseTransport(network: TransportNetwork, town: TownWorld): TransportDiagnostics {
  const isolatedNodeIds = network.nodes.filter((node) => node.connectedEdgeIds.length === 0).map((node) => node.id);
  const waterCrossingEdgeIds: string[] = [];
  for (const edge of network.edges) {
    if (edge.kind === "bridge" || !town.river) continue;
    for (let i = 0; i < edge.points.length - 1; i += 1) {
      const a = edge.points[i]!;
      const b = edge.points[i + 1]!;
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(1, Math.ceil(length / RIVER_SAMPLE));
      let wet = false;
      for (let step = 0; step <= steps; step += 1) {
        const t = step / steps;
        const point = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
        if (riverDistance(town.river, point) < town.river.width / 2 - 0.3) {
          wet = true;
          break;
        }
      }
      if (wet) {
        waterCrossingEdgeIds.push(edge.id);
        break;
      }
    }
  }
  const unreachableLoadingZoneIds = network.loadingZones
    .filter((zone) => {
      const node = network.nodes.find((candidate) => candidate.id === zone.nodeId);
      return !node || node.connectedEdgeIds.length === 0;
    })
    .map((zone) => zone.id);
  return {
    nodeCount: network.nodes.length,
    edgeCount: network.edges.length,
    loadingZoneCount: network.loadingZones.length,
    bridgeEdgeCount: network.edges.filter((edge) => edge.kind === "bridge").length,
    narrowEdgeCount: network.edges.filter((edge) => edge.isNarrow).length,
    isolatedNodeIds,
    waterCrossingEdgeIds,
    unreachableLoadingZoneIds,
  };
}
