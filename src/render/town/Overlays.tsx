import { useMemo } from "react";
import * as THREE from "three";
import type { TownWorld } from "../../world/types";

const ZONE_COLORS: Record<string, string> = {
  residential: "#8fbf7f",
  commercial: "#e8b46c",
  office: "#7ab0d8",
  civic: "#c99ad0",
  park: "#a0c890",
  mixed: "#d8a8a0",
};

function shapeFromPolygon(pts: { x: number; z: number }[]): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(pts[0].x, -pts[0].z);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i].x, -pts[i].z);
  s.closePath();
  return s;
}

interface TintedPolygon {
  polygon: { x: number; z: number }[];
  color: string;
}

/**
 * 一整层压成一个几何：每个多边形只三角化一次，直接写进同一份 position + color 缓冲。
 * 七个分析图层原来是一块地块一个 mesh、一块配一份材质，全开时 590 个 draw call。
 * 顶点色的取值路径与 `new THREE.Color(hex)` 相同，所以换合批不掉色。
 */
function mergeTintedPolygons(items: readonly TintedPolygon[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tint = new THREE.Color();
  for (const item of items) {
    if (item.polygon.length < 3) continue;
    const source = new THREE.ShapeGeometry(shapeFromPolygon(item.polygon));
    const attribute = source.getAttribute("position");
    const base = positions.length / 3;
    tint.set(item.color);
    for (let i = 0; i < attribute.count; i++) {
      positions.push(attribute.getX(i), 0, -attribute.getY(i));
      colors.push(tint.r, tint.g, tint.b);
    }
    const index = source.getIndex();
    if (index) for (let i = 0; i < index.count; i++) indices.push(base + index.getX(i));
    source.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

function OverlayPlane({ geometry, opacity, y }: { geometry: THREE.BufferGeometry; opacity: number; y: number }) {
  return (
    <mesh geometry={geometry} position={[0, y, 0]}>
      <meshBasicMaterial vertexColors transparent opacity={opacity} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}

export function BlockOverlay({ world }: { world: TownWorld }) {
  const geometry = useMemo(
    () => mergeTintedPolygons(world.blocks.map((b) => ({ polygon: b.polygon, color: "#8888ff" }))),
    [world.blocks],
  );
  return <OverlayPlane geometry={geometry} opacity={0.08} y={0.06} />;
}

export function ParcelOverlay({ world }: { world: TownWorld }) {
  const geometry = useMemo(
    () => mergeTintedPolygons(world.parcels.map((p) => ({ polygon: p.polygon, color: "#ffaa44" }))),
    [world.parcels],
  );
  return <OverlayPlane geometry={geometry} opacity={0.12} y={0.07} />;
}

export function ZoneOverlay({ world }: { world: TownWorld }) {
  const geometry = useMemo(
    () => mergeTintedPolygons(world.blocks.map((b) => ({ polygon: b.polygon, color: ZONE_COLORS[b.zone] ?? "#cccccc" }))),
    [world.blocks],
  );
  return <OverlayPlane geometry={geometry} opacity={0.3} y={0.08} />;
}
