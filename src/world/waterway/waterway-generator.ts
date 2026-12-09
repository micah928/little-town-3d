import type { WorldPoint3 } from "../coordinates";
import type { Bridge, TownWorld } from "../types";
import { riverCenterAtX, riverDistance, riverNormalAtX } from "../river/river-geometry";
import {
  type DockingSlot,
  type WaterwayAssets,
  type WaterwayDiagnostics,
  type WaterwayEdge,
  type WaterwayNetwork,
  type WaterwayNode,
} from "./waterway-types";

/** Boats sail only where the channel is at least this deep. */
export const MIN_CHANNEL_DEPTH = 1.2;
/** Dock slots sit this far from the bank, measured to the channel centre. */
const SLOT_INSET = 3.2;
const CHANNEL_LANE = 0.22;
const DOCK_APPROACH_WIDTH = 9;
/** Approach marks sit just inside the bank so the channel stays navigable. */
const BRIDGE_APPROACH_INSET = 2;
const MAX_BOAT_LENGTH = 20;
const MAX_BOAT_WIDTH = 5;
/** Berth geometry shared by every docking slot. */
const BERTH_LENGTH = 22;
const BERTH_WIDTH = 6;
/** Distance a boat lines up behind the berth, along the channel tangent. */
const BERTH_APPROACH_DISTANCE = 8;
/** 桥面投影与泊位之间留的净距。 */
const BRIDGE_BERTH_CLEARANCE = 1;
/** 相邻两个泊位之间至少留的缝，避免两条 22 m 的泊位首尾相压。 */
const BERTH_MIN_GAP = 1;
/** 系泊点沿河岸让位的步长与最大步数（40 × 2 m = 80 m）。 */
const BERTH_RELOCATE_STEP = 2;
const BERTH_RELOCATE_TRIES = 40;

/**
 * 桥面在水上占一块投影，一头撑进桥下的泊位等于船停桥孔里。
 * 矩形取四点包围盒，与 spatial-audit.ts 的 berthBox 同式，保证与裁判同口径。
 */
function berthHitsBridgeDeck(position: { x: number; z: number }, heading: number, bridges: readonly Bridge[]): boolean {
  if (bridges.length === 0) return false;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const halfWidth = BERTH_WIDTH / 2;
  const halfLength = BERTH_LENGTH / 2;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const [lx, lz] of [
    [-halfWidth, -halfLength],
    [halfWidth, -halfLength],
    [halfWidth, halfLength],
    [-halfWidth, halfLength],
  ]) {
    const x = position.x + lx * cos + lz * sin;
    const z = position.z - lx * sin + lz * cos;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  for (const bridge of bridges) {
    const deckMinX = bridge.center.x - bridge.deckWidth / 2 - BRIDGE_BERTH_CLEARANCE;
    const deckMaxX = bridge.center.x + bridge.deckWidth / 2 + BRIDGE_BERTH_CLEARANCE;
    const deckMinZ = Math.min(bridge.start.z, bridge.end.z) - BRIDGE_BERTH_CLEARANCE;
    const deckMaxZ = Math.max(bridge.start.z, bridge.end.z) + BRIDGE_BERTH_CLEARANCE;
    if (maxX <= deckMinX || minX >= deckMaxX || maxZ <= deckMinZ || minZ >= deckMaxZ) continue;
    return true;
  }
  return false;
}
/** How far the bow/stern lines run from the hull towards the quay. */
const BERTH_MOORING_OFFSET = BERTH_WIDTH / 2 - 0.7;

interface NodeDraft {
  id: string;
  position: WorldPoint3;
  edges: Set<string>;
  type: WaterwayNode["type"];
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function pointDistance(a: WorldPoint3, b: WorldPoint3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/**
 * One mooring station: `end` is +1 for the bow and -1 for the stern, and the
 * station is pushed towards the quay by the channel normal so it sits on the
 * hull's shore side rather than on the sailing line.
 */
function mooringStation(
  centre: WorldPoint3,
  tangent: { x: number; z: number },
  normal: { x: number; z: number },
  shoreSign: number,
  end: number,
): WorldPoint3 {
  const along = (BERTH_LENGTH / 2 - 1) * end;
  const across = BERTH_MOORING_OFFSET * shoreSign;
  return {
    x: round(centre.x + tangent.x * along + normal.x * across),
    y: centre.y,
    z: round(centre.z + tangent.z * along + normal.z * across),
  };
}

/**
 * The navigable channel follows the river centreline. Edges are undirected in
 * geometry; `direction` records which way the lane may be driven, and boats
 * keep to their own side of the centreline (see navigation-lanes.ts).
 */
export function buildWaterwayNetwork(town: TownWorld): WaterwayAssets {
  const river = town.river;
  if (!river) {
    const empty: WaterwayNetwork = { version: `${town.seed}:waterway:0:0`, nodes: [], edges: [], slots: [] };
    return {
      network: empty,
      diagnostics: {
        nodeCount: 0,
        edgeCount: 0,
        slotCount: 0,
        bridgeApproachCount: 0,
        shallowEdgeIds: [],
        isolatedNodeIds: [],
        slotsOutsideWaterIds: [],
      },
    };
  }

  const nodeDrafts = new Map<string, NodeDraft>();
  const edges: WaterwayEdge[] = [];
  const centerline = river.centerline.map((point) => ({ x: round(point.x), y: 0, z: round(point.z) }));
  const channelIds: string[] = [];

  centerline.forEach((point, index) => {
    const id = "wna-" + String(index).padStart(3, "0");
    channelIds.push(id);
    nodeDrafts.set(id, {
      id,
      position: point,
      edges: new Set<string>(),
      type: index === 0 || index === centerline.length - 1 ? "turning-area" : "channel",
    });
  });

  const laneWidth = round(river.width * (1 - CHANNEL_LANE * 2), 2);

  for (let i = 1; i < channelIds.length; i += 1) {
    const fromId = channelIds[i - 1]!;
    const toId = channelIds[i]!;
    const from = nodeDrafts.get(fromId)!;
    const to = nodeDrafts.get(toId)!;
    const draft: WaterwayEdge = {
      id: "wa-" + String(edges.length).padStart(4, "0"),
      fromNodeId: fromId,
      toNodeId: toId,
      points: [{ ...from.position }, { ...to.position }],
      length: round(pointDistance(from.position, to.position)),
      width: laneWidth,
      depth: round(river.depth, 2),
      direction: "bidirectional",
      maxVesselWidth: MAX_BOAT_WIDTH,
      maxVesselLength: MAX_BOAT_LENGTH,
      maxSpeed: 2.4,
      costFactor: 1,
    };
    edges.push(draft);
    from.edges.add(draft.id);
    to.edges.add(draft.id);
  }

  const bridgeApproachNodes: string[] = [];
  for (const bridge of town.bridges ?? []) {
    const centerZ = riverCenterAtX(river, bridge.center.x).z;
    for (const side of [-1, 1] as const) {
      const z = centerZ + side * Math.max(2, river.width / 2 - BRIDGE_APPROACH_INSET);
      const anchor = { x: round(bridge.center.x), y: 0, z: round(z) };
      let best = channelIds[0]!;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const id of channelIds) {
        const distance = pointDistance(nodeDrafts.get(id)!.position, anchor);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = id;
        }
      }
      const nodeId = `wna-bridge-${bridge.id}-${side < 0 ? "south" : "north"}`;
      nodeDrafts.set(nodeId, { id: nodeId, position: anchor, edges: new Set<string>(), type: "bridge-approach" });
      const draft: WaterwayEdge = {
        id: "wa-" + String(edges.length).padStart(4, "0"),
        fromNodeId: nodeId,
        toNodeId: best,
        points: [{ ...anchor }, { ...nodeDrafts.get(best)!.position }],
        length: round(pointDistance(anchor, nodeDrafts.get(best)!.position)),
        width: laneWidth,
        depth: round(river.depth, 2),
        direction: "bidirectional",
        maxVesselWidth: MAX_BOAT_WIDTH,
        maxVesselLength: MAX_BOAT_LENGTH,
        maxSpeed: 1.6,
        costFactor: 1.15,
        bridgeId: bridge.id,
      };
      edges.push(draft);
      nodeDrafts.get(nodeId)!.edges.add(draft.id);
      nodeDrafts.get(best)!.edges.add(draft.id);
      bridgeApproachNodes.push(nodeId);
    }
  }

  const slots: DockingSlot[] = [];
  const placedBerthX: Record<string, number[]> = {};
  const docks = [...(town.docks ?? [])].sort((a, b) => a.id.localeCompare(b.id));
  for (const dock of docks) {
    // 桥面在水上占一块投影：泊位一头撑进桥下，船就停不进去。码头本体、工作点与步行
    // 网络都不动，只把泊位节点（连同系泊点）沿河岸滑到桥影之外；滑不到就留原位。
    // A berth lies along the channel rather than across it: quarter-turn the
    // centre-line normal into the tangent (n.z, -n.x). The centre line runs in
    // +x order, so n.z > 0 and every berth faces downstream on both banks.
    const placeSlot = (x: number) => {
      const c = riverCenterAtX(river, x);
      const towardWater = dock.position.z < c.z ? 1 : -1;
      const z = round(c.z + towardWater * Math.max(1, river.width / 2 - SLOT_INSET));
      const n = riverNormalAtX(river, x);
      const t = { x: n.z, z: -n.x };
      return {
        position: { x: round(x), y: 0, z } as WorldPoint3,
        normal: n,
        tangent: t,
        heading: Math.atan2(t.x, t.z),
      };
    };
    const placed = placedBerthX[dock.side] ?? [];
    const usable = (spot: ReturnType<typeof placeSlot>): boolean =>
      !berthHitsBridgeDeck(spot.position, spot.heading, town.bridges ?? []) &&
      placed.every((other) => Math.abs(spot.position.x - other) >= BERTH_LENGTH + BERTH_MIN_GAP);
    let spot = placeSlot(dock.position.x);
    for (let k = 1; k <= BERTH_RELOCATE_TRIES && !usable(spot); k++) {
      const right = placeSlot(dock.position.x + k * BERTH_RELOCATE_STEP);
      if (usable(right)) {
        spot = right;
        break;
      }
      const left = placeSlot(dock.position.x - k * BERTH_RELOCATE_STEP);
      if (usable(left)) {
        spot = left;
        break;
      }
    }
    placedBerthX[dock.side] = [...placed, spot.position.x];
    const slotPosition = spot.position;
    const slotNormal = spot.normal;
    const tangent = spot.tangent;
    const slotHeading = spot.heading;
    const centerZ = riverCenterAtX(river, slotPosition.x).z;
    const slotNodeId = `wna-dock-${dock.id}`;
    nodeDrafts.set(slotNodeId, {
      id: slotNodeId,
      position: slotPosition,
      edges: new Set<string>(),
      type: "dock",
    });
    let best = channelIds[0]!;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const id of channelIds) {
      const distance = pointDistance(nodeDrafts.get(id)!.position, slotPosition);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = id;
      }
    }
    const draft: WaterwayEdge = {
      id: "wa-" + String(edges.length).padStart(4, "0"),
      fromNodeId: slotNodeId,
      toNodeId: best,
      points: [{ ...slotPosition }, { ...nodeDrafts.get(best)!.position }],
      length: round(pointDistance(slotPosition, nodeDrafts.get(best)!.position)),
      width: Math.min(DOCK_APPROACH_WIDTH, laneWidth),
      depth: round(Math.min(river.depth, 2.2), 2),
      direction: "bidirectional",
      maxVesselWidth: MAX_BOAT_WIDTH,
      maxVesselLength: MAX_BOAT_LENGTH,
      maxSpeed: 1.1,
      costFactor: 1.3,
    };
    edges.push(draft);
    nodeDrafts.get(slotNodeId)!.edges.add(draft.id);
    nodeDrafts.get(best)!.edges.add(draft.id);
    const allowedBoatTypes =
      dock.type === "passenger"
        ? ["passenger", "combo", "pleasure", "fishing"]
        : ["caochuan", "freighter", "combo", "fishing"];
    // The quay stands on the dock's side of the centre line, so a mooring
    // station is pushed along the normal towards it by this sign.
    const shoreSign = dock.position.z > centerZ ? 1 : -1;
    const waterDepth = round(Math.min(river.depth, 2.2), 2);
    slots.push({
      id: `ds-${dock.id}`,
      dockId: dock.id,
      nodeId: slotNodeId,
      position: slotPosition,
      heading: slotHeading,
      allowedBoatTypes,
      depth: waterDepth,
      width: Math.min(DOCK_APPROACH_WIDTH, laneWidth),
      berth: {
        position: { ...slotPosition },
        heading: slotHeading,
        waterSide: dock.side,
        berthLength: BERTH_LENGTH,
        berthWidth: BERTH_WIDTH,
        mooringPositions: [
          mooringStation(slotPosition, tangent, slotNormal, shoreSign, 1),
          mooringStation(slotPosition, tangent, slotNormal, shoreSign, -1),
        ],
        approachPosition: {
          x: round(slotPosition.x - tangent.x * BERTH_APPROACH_DISTANCE),
          y: slotPosition.y,
          z: round(slotPosition.z - tangent.z * BERTH_APPROACH_DISTANCE),
        },
        approachDirection: { x: round(tangent.x, 4), z: round(tangent.z, 4) },
        waterDepth,
        allowedBoatTypes: [...allowedBoatTypes],
        reservedBoatId: null,
      },
    });
  }

  const nodes: WaterwayNode[] = [...nodeDrafts.values()]
    .filter((draft) => draft.edges.size > 0)
    .map((draft) => ({
      id: draft.id,
      position: draft.position,
      type: draft.type,
      connectedEdgeIds: [...draft.edges].sort(),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const network: WaterwayNetwork = {
    version: `${river.id ?? "river"}:waterway:${nodes.length}:${edges.length}`,
    nodes,
    edges,
    slots,
  };
  return { network, diagnostics: diagnoseWaterway(network, town) };
}

export function diagnoseWaterway(network: WaterwayNetwork, town: TownWorld): WaterwayDiagnostics {
  const shallowEdgeIds = network.edges.filter((edge) => edge.depth < MIN_CHANNEL_DEPTH).map((edge) => edge.id);
  const isolatedNodeIds = network.nodes.filter((node) => node.connectedEdgeIds.length === 0).map((node) => node.id);
  const slotsOutsideWaterIds = town.river
    ? network.slots.filter((slot) => riverDistance(town.river!, slot.position) > town.river!.width / 2).map((slot) => slot.id)
    : [];
  return {
    nodeCount: network.nodes.length,
    edgeCount: network.edges.length,
    slotCount: network.slots.length,
    bridgeApproachCount: network.nodes.filter((node) => node.type === "bridge-approach").length,
    shallowEdgeIds,
    isolatedNodeIds,
    slotsOutsideWaterIds,
  };
}
