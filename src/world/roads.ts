import type { RoadNetwork, RoadEdge, RoadNode, RoadType } from "./types";
import type { TownConfig } from "./config";

let edgeSeq = 0;
let nodeSeq = 0;

function resetSequences(): void {
  edgeSeq = 0;
  nodeSeq = 0;
}

function makeNode(position: { x: number; z: number }, type: "intersection" | "endpoint"): RoadNode {
  return {
    id: `node-${(nodeSeq++).toString().padStart(3, "0")}`,
    position,
    type,
  };
}

function makeEdge(
  from: RoadNode,
  to: RoadNode,
  type: RoadType,
  width: number
): RoadEdge {
  return {
    id: `edge-${(edgeSeq++).toString().padStart(3, "0")}`,
    fromNodeId: from.id,
    toNodeId: to.id,
    type,
    width,
    points: [{ x: from.position.x, z: from.position.z }, { x: to.position.x, z: to.position.z }],
  };
}

/**
 * Build a Manhattan grid road network from config.
 * Vertical roads run along Z at fixed X; horizontal roads run along X at fixed Z.
 * Nodes are generated at every intersection and at road endpoints (touching town boundary).
 */
export function generateRoadNetwork(config: TownConfig): RoadNetwork {
  resetSequences();

  const minX = -config.width / 2;
  const maxX = config.width / 2;
  const minZ = -config.depth / 2;
  const maxZ = config.depth / 2;

  const verticals = [...config.verticalRoads].sort((a, b) => a.coordinate - b.coordinate);
  const horizontals = [...config.horizontalRoads].sort((a, b) => a.coordinate - b.coordinate);

  const nodes: RoadNode[] = [];
  const edges: RoadEdge[] = [];
  const nodeAt = new Map<string, RoadNode>();

  // Create intersection nodes at every vertical × horizontal crossing.
  for (const v of verticals) {
    for (const h of horizontals) {
      const n = makeNode({ x: v.coordinate, z: h.coordinate }, "intersection");
      nodes.push(n);
      nodeAt.set(`${v.coordinate},${h.coordinate}`, n);
    }
  }

  // Vertical road segments — run the full town depth.
  for (const v of verticals) {
    const x = v.coordinate;
    const width = config.roadWidths[v.type];
    const top = makeNode({ x, z: minZ }, "endpoint");
    const bottom = makeNode({ x, z: maxZ }, "endpoint");
    nodes.push(top, bottom);
    // Order nodes by Z and chain them.
    const chain = [top, ...horizontals.map((h) => nodeAt.get(`${x},${h.coordinate}`)!), bottom];
    for (let i = 0; i < chain.length - 1; i++) {
      edges.push(makeEdge(chain[i], chain[i + 1], v.type, width));
    }
  }

  // Horizontal road segments — run the full town width.
  for (const h of horizontals) {
    const z = h.coordinate;
    const width = config.roadWidths[h.type];
    const left = makeNode({ x: minX, z }, "endpoint");
    const right = makeNode({ x: maxX, z }, "endpoint");
    nodes.push(left, right);
    const chain = [left, ...verticals.map((v) => nodeAt.get(`${v.coordinate},${z}`)!), right];
    for (let i = 0; i < chain.length - 1; i++) {
      edges.push(makeEdge(chain[i], chain[i + 1], h.type, width));
    }
  }

  return { nodes, edges };
}
