import { useMemo } from "react";
import * as THREE from "three";
import type { TownWorld } from "../../world/types";

export interface RoadTone {
  /** Running surface colour. */
  surface: string;
  /** Kerb strips; historical streets have none because the width already includes them. */
  sidewalk?: string;
  /** Lane markings are a modern signal and are omitted when absent. */
  line?: string;
}

export const MODERN_ROAD_TONE: RoadTone = { surface: "#a6a4a0", sidewalk: "#d4d0c8", line: "#f0ede6" };
export const HISTORICAL_ROAD_TONE: RoadTone = { surface: "#8A7A5F", sidewalk: "#AFA695" };

export interface RoadRendererProps {
  world: TownWorld;
  tone?: RoadTone;
  /** Kerb width per edge; returning 0 leaves the street with a bare earth edge. */
  kerbWidth?: (edge: { type?: string; streetClass?: string }) => number;
}

export function RoadRenderer({ world, tone = MODERN_ROAD_TONE, kerbWidth }: RoadRendererProps) {
  const { asphaltGeos, sidewalkGeos, lineGeos } = useMemo(() => {
    const asphaltGeos: THREE.BufferGeometry[] = [];
    const sidewalkGeos: THREE.BufferGeometry[] = [];
    const lineGeos: THREE.BufferGeometry[] = [];

    for (const edge of world.roads.edges) {
      // The historical road graph adds one bridge-approach edge per bridge whose
      // endpoints are the two deck ends. It exists for routeing only; the bridge
      // mesh already spans the water, so drawing it here would lay an earth road
      // across the river and hide the water surface below the deck.
      if (edge.streetClass === "bridge-approach") continue;
      const a = edge.points[0];
      const b = edge.points[edge.points.length - 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const angle = Math.atan2(dz, dx);
      const cx = (a.x + b.x) / 2;
      const cz = (a.z + b.z) / 2;

      const asphalt = new THREE.PlaneGeometry(len, edge.width);
      asphalt.rotateX(-Math.PI / 2);
      asphalt.rotateY(-angle);
      asphalt.translate(cx, 0.02, cz);
      asphaltGeos.push(asphalt);

      const sw = tone.sidewalk ? (kerbWidth ? kerbWidth(edge) : world.config.sidewalkWidth) : 0;
      for (const side of tone.sidewalk && sw > 0.05 ? [-1, 1] : []) {
        const nx = -dz / len;
        const nz = dx / len;
        const offset = edge.width / 2 + sw / 2;
        const strip = new THREE.PlaneGeometry(len, sw);
        strip.rotateX(-Math.PI / 2);
        strip.rotateY(-angle);
        strip.translate(cx + nx * offset * side, 0.04, cz + nz * offset * side);
        sidewalkGeos.push(strip);
      }

      if (tone.line && (edge.type === "arterial" || edge.type === "collector")) {
        const dashes = Math.floor(len / 4);
        for (let i = 0; i < dashes; i++) {
          const t0 = (i * 4 + 0.5) / len;
          const t1 = (i * 4 + 2.0) / len;
          const dLen = (t1 - t0) * len;
          const midT = (t0 + t1) / 2;
          const dash = new THREE.PlaneGeometry(dLen, 0.2);
          dash.rotateX(-Math.PI / 2);
          dash.rotateY(-angle);
          dash.translate(a.x + dx * midT, 0.03, a.z + dz * midT);
          lineGeos.push(dash);
        }
      }
    }
    return { asphaltGeos, sidewalkGeos, lineGeos };
  }, [world, tone, kerbWidth]);

  const mergedAsphalt = useMemo(() => mergeGeos(asphaltGeos), [asphaltGeos]);
  const mergedSidewalk = useMemo(() => mergeGeos(sidewalkGeos), [sidewalkGeos]);
  const mergedLine = useMemo(() => mergeGeos(lineGeos), [lineGeos]);

  return (
    <group>
      {mergedAsphalt && (
        <mesh geometry={mergedAsphalt} receiveShadow>
          <meshLambertMaterial color={tone.surface} />
        </mesh>
      )}
      {mergedSidewalk && tone.sidewalk && (
        <mesh geometry={mergedSidewalk} receiveShadow>
          <meshLambertMaterial color={tone.sidewalk} />
        </mesh>
      )}
      {mergedLine && tone.line && (
        <mesh geometry={mergedLine}>
          <meshLambertMaterial color={tone.line} />
        </mesh>
      )}
    </group>
  );
}

function mergeGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  const merged = new THREE.BufferGeometry();
  const positions: number[] = [];
  const normals: number[] = [];
  for (const g of geos) {
    const g2 = g.index ? g.toNonIndexed() : g;
    const pos = g2.getAttribute("position");
    const nor = g2.getAttribute("normal");
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
    }
  }
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return merged;
}
