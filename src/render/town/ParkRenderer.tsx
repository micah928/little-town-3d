import { useMemo } from "react";
import * as THREE from "three";
import type { GreenSpace, TownWorld } from "../../world/types";
import { parkPathLines } from "../../world/historical-props/park-plan";

function polygonToShape(pts: { x: number; z: number }[]): THREE.Shape {
  const s = new THREE.Shape();
  if (pts.length === 0) return s;
  s.moveTo(pts[0].x, -pts[0].z);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i].x, -pts[i].z);
  s.closePath();
  return s;
}

/** A flat ribbon per path centreline, merged into one geometry for the whole park. */
function pathGeometry(greens: readonly GreenSpace[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  let cursor = 0;
  for (const green of greens) for (const line of parkPathLines(green)) {
    const half = line.width / 2;
    for (let i = 0; i < line.points.length - 1; i += 1) {
      const a = line.points[i];
      const b = line.points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * half;
      const nz = (dx / len) * half;
      const y = 0.035;
      positions.push(
        a.x + nx, y, a.z + nz,
        a.x - nx, y, a.z - nz,
        b.x + nx, y, b.z + nz,
        b.x - nx, y, b.z - nz
      );
      indices.push(cursor, cursor + 1, cursor + 2, cursor + 1, cursor + 3, cursor + 2);
      cursor += 4;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function ParkRenderer({ world, color = "#a8c49a" }: { world: TownWorld; color?: string }) {
  const pathGeo = useMemo(() => pathGeometry(world.greenSpaces), [world.greenSpaces]);
  const geos = useMemo(
    () =>
      world.greenSpaces.map((g) => {
        const shape = polygonToShape(g.polygon);
        const geo = new THREE.ShapeGeometry(shape);
        geo.rotateX(-Math.PI / 2);
        const position = geo.getAttribute("position");
        const base = new THREE.Color(color);
        const variants = ["#6f8b54", "#7f9c62", "#8aa96b", "#78945c"].map((hex) => new THREE.Color(hex));
        const colours = new Float32Array(position.count * 3);
        for (let i = 0; i < position.count; i += 1) {
          const x = position.getX(i);
          const z = position.getZ(i);
          const roll = Math.abs(Math.sin(x * 0.31 + z * 0.47) * 43758.5453) % 1;
          const tint = base.clone().lerp(variants[Math.floor(roll * variants.length)], 0.38);
          colours[i * 3] = tint.r;
          colours[i * 3 + 1] = tint.g;
          colours[i * 3 + 2] = tint.b;
        }
        geo.setAttribute("color", new THREE.BufferAttribute(colours, 3));
        return geo;
      }),
    [world.greenSpaces, color]
  );

  return (
    <group>
      {geos.map((geo, i) => (
        <mesh key={i} geometry={geo} position={[0, 0.015, 0]} receiveShadow>
          <meshLambertMaterial vertexColors side={THREE.DoubleSide} />
        </mesh>
      ))}
      <mesh geometry={pathGeo} receiveShadow>
        <meshLambertMaterial color="#b9a37e" side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
