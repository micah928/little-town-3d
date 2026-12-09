import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { TownWorld } from "../../world/types";
import { riverZAt } from "../../world/riverfront/frontage-generator";
import { riverRings } from "./river-ribbon";
import { useSimulationStore } from "../store/useSimulationStore";
import { buildCompoundOverlay } from "../compound/compound-overlay-data";
import { SNOW_SHEEN, snowSheenIntensity } from "../environment/snow-light";


/** How far the city platform reaches below grade, and how much its base pulls in. */
const PLATFORM_DROP = 4;
const PLATFORM_INSET = 1.2;

/**
 * The ground plate. A hole polygon lets the river sit below grade instead of
 * being painted on top of the terrain, and a tapered skirt closes the sides so
 * the town sits on a risen platform rather than a floating rectangle.
 */
export function GroundRenderer({
  world,
  showGrid,
  color = "#cdd8c6",
}: {
  world: TownWorld;
  showGrid: boolean;
  color?: string;
}) {
  const { width, depth } = world.config;
  const halfW = width / 2;
  const halfD = depth / 2;
  const rim = useMemo(() => {
    const h = 1.2;
    const out = 0.15;
    const hw = halfW + out;
    const hd = halfD + out;
    const river = world.river;
    const gapAt = (x: number): [number, number] => {
      if (!river) return [hd, hd];
      const z = riverZAt(river, x);
      const half = river.width / 2 + 1.4;
      return [z - half, z + half];
    };
    const east = gapAt(halfW);
    const west = gapAt(-halfW);
    const spans: Array<[[number, number], [number, number]]> = [
      [[-hw, -hd], [hw, -hd]],
      [[hw, hd], [-hw, hd]],
      [[hw, -hd], [hw, Math.max(-hd, east[0])]],
      [[hw, Math.min(hd, east[1]), ], [hw, hd]],
      [[-hw, hd], [-hw, Math.max(-hd, west[1])]],
      [[-hw, Math.min(hd, west[0])], [-hw, -hd]],
    ];
    const positions: number[] = [];
    for (const [a, b] of spans) {
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01) continue;
      positions.push(a[0], 0.18, a[1], b[0], 0.18, b[1], b[0], -h, b[1]);
      positions.push(a[0], 0.18, a[1], b[0], -h, b[1], a[0], -h, a[1]);
    }
    const inset = 0.6;
    const inner = (p: [number, number]): [number, number] => [
      Math.sign(p[0]) * (Math.abs(p[0]) - inset),
      Math.sign(p[1]) * (Math.abs(p[1]) - inset),
    ];
    for (const [a, b] of spans) {
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01) continue;
      const c = inner(a);
      const d = inner(b);
      positions.push(a[0], 0.06, a[1], b[0], 0.06, b[1], d[0], 0.06, d[1]);
      positions.push(a[0], 0.06, a[1], d[0], 0.06, d[1], c[0], 0.06, c[1]);
    }
    // Open the four jamb faces at the east and west water gates: without them
    // the cut skirt would show an open cardboard edge at the culvert mouth.
    const jamb = (x: number, z: number, side: number) => {
      const outer = x;
      const innerX = x - side * PLATFORM_INSET;
      positions.push(outer, 0.18, z, innerX, -PLATFORM_DROP, z, outer, -h, z);
      positions.push(outer, 0.18, z, outer, -PLATFORM_DROP, z, innerX, -PLATFORM_DROP, z);
    };
    if (river) {
      for (const z of east) jamb(halfW, z, 1);
      for (const z of west) jamb(-halfW, z, -1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return geo;
  }, [halfW, halfD, world.river]);
  const snowRef = useRef<THREE.Mesh | null>(null);
  const snowLevel = useRef(0);
  const courtyardRef = useRef<THREE.InstancedMesh | null>(null);
  const courtyardLevel = useRef(0);

  const geometry = useMemo(() => {
    const shapeFor = (north: boolean) => {
      const shape = new THREE.Shape();
      const edgeZ = north ? halfD : -halfD;
      shape.moveTo(-halfW, -edgeZ);
      shape.lineTo(halfW, -edgeZ);
      if (!world.river) {
        shape.lineTo(halfW, edgeZ);
        shape.lineTo(-halfW, edgeZ);
        shape.closePath();
        return shape;
      }
      const half = world.river.width / 2;
      const bank = riverRings(world.river).map((ring) => {
        const a = { x: ring.cx + ring.nx * half, z: ring.cz + ring.nz * half };
        const b = { x: ring.cx - ring.nx * half, z: ring.cz - ring.nz * half };
        const point = north ? (a.z >= b.z ? a : b) : (a.z <= b.z ? a : b);
        return {
          x: THREE.MathUtils.clamp(point.x, -halfW, halfW),
          z: THREE.MathUtils.clamp(point.z, -halfD, halfD),
        };
      });
      if (bank.length === 0) {
        shape.lineTo(halfW, -edgeZ);
        shape.lineTo(-halfW, -edgeZ);
        shape.closePath();
        return shape;
      }
      shape.lineTo(halfW, -bank[bank.length - 1].z);
      for (let i = bank.length - 1; i >= 0; i -= 1) shape.lineTo(bank[i].x, -bank[i].z);
      shape.lineTo(-halfW, -edgeZ);
      shape.closePath();
      return shape;
    };
    const parts = [new THREE.ShapeGeometry(shapeFor(true)), new THREE.ShapeGeometry(shapeFor(false))];
    const geo = mergeGeometries(parts, false);
    if (!geo) throw new Error('ground geometry merge failed');
    geo.rotateX(-Math.PI / 2);
    for (const part of parts) part.dispose();
    return geo;
  }, [width, depth, world.river]);

  const skirt = useMemo(() => {
    const halfW = width / 2;
    const halfD = depth / 2;
    const bevelInset = 0;
    const bevelDrop = 0.9;
    const bandColors = [0.80, 0.64, 0.48, 0.34].map((v) => new THREE.Color(color).multiplyScalar(v));
    const bevelTop = new THREE.Color(color).multiplyScalar(0.92);
    const positions: number[] = [];
    const colors: number[] = [];
    const lower = (x: number, z: number, inset: number): [number, number] => {
      const lx = x === -halfW ? -halfW + inset : x === halfW ? halfW - inset : x;
      const lz = z === -halfD ? -halfD + inset : z === halfD ? halfD - inset : z;
      return [lx, lz];
    };
    const quad = (
      a: [number, number], b: [number, number],
      by: number, ay: number,
      topInset: number, bottomInset: number,
      topColor: THREE.Color, bottomColor: THREE.Color,
    ) => {
      const [ax, az] = lower(a[0], a[1], topInset);
      const [bx, bz] = lower(b[0], b[1], topInset);
      const [cx, cz] = lower(a[0], a[1], bottomInset);
      const [dx, dz] = lower(b[0], b[1], bottomInset);
      positions.push(ax, ay, az, bx, ay, bz, dx, by, dz);
      positions.push(ax, ay, az, dx, by, dz, cx, by, cz);
      for (let i = 0; i < 3; i += 1) colors.push(topColor.r, topColor.g, topColor.b);
      for (let i = 0; i < 3; i += 1) colors.push(bottomColor.r, bottomColor.g, bottomColor.b);
    };
    const sides: Array<[[number, number], [number, number]]> = [
      [[-halfW, -halfD], [halfW, -halfD]],
      [[halfW, halfD], [-halfW, halfD]],
      [[halfW, -halfD], [halfW, halfD]],
      [[-halfW, halfD], [-halfW, -halfD]],
    ];
    for (const [a, b] of sides) {
      quad(a, b, -bevelDrop, 0, 0, 0, bevelTop, bandColors[0]);
      for (let k = 0; k < 3; k += 1) {
        const t0 = k / 3;
        const t1 = (k + 1) / 3;
        const y0 = -bevelDrop + (PLATFORM_DROP - bevelDrop) * -t0;
        const y1 = -bevelDrop + (PLATFORM_DROP - bevelDrop) * -t1;
        const inset0 = bevelInset + (PLATFORM_INSET - bevelInset) * t0;
        const inset1 = bevelInset + (PLATFORM_INSET - bevelInset) * t1;
        quad(a, b, y1, y0, inset0, inset1, bandColors[k], bandColors[k + 1]);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, [width, depth, color, world.river]);

  // A single translucent blanket over the same silhouette: the river hole is
  // preserved, so snow settles on streets and fields but never on the water.
  const snowMaterial = useMemo(
    () =>
      new THREE.MeshLambertMaterial({
        color: "#eef2ed",
        emissive: SNOW_SHEEN.clone(),
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    []
  );
  // Courtyard plates are separate from the road blanket: they keep more snow in
  // walled shade and read as bright inner yards instead of a painted roof.
  const courtyardQuads = useMemo(
    () =>
      buildCompoundOverlay(world, {
        bounds: false,
        courtyards: true,
        entrances: false,
        paths: false,
        frontage: false,
      }).quads,
    [world]
  );
  const courtyardGeometry = useMemo(() => new THREE.BoxGeometry(1, 0.025, 1), []);
  const courtyardMaterial = useMemo(
    () =>
      new THREE.MeshLambertMaterial({
        color: "#eef2ed",
        emissive: SNOW_SHEEN.clone(),
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    []
  );
  useEffect(() => {
    const mesh = courtyardRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    courtyardQuads.forEach((quad, index) => {
      dummy.position.set(quad.x, quad.y + 0.02, quad.z);
      dummy.rotation.set(0, quad.rotation, 0);
      dummy.scale.set(quad.width, 1, quad.depth);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.count = courtyardQuads.length;
    mesh.instanceMatrix.needsUpdate = true;
  }, [courtyardQuads]);
  useEffect(
    () => () => {
      courtyardGeometry.dispose();
      courtyardMaterial.dispose();
    },
    [courtyardGeometry, courtyardMaterial]
  );

  useFrame(() => {
    const engine = useSimulationStore.getState().simulation?.engine;
    const climate = engine?.weather.climateFor(engine.clock.totalMinutes);
    const target = climate?.surfaces?.road.coverage ?? 0;
    snowLevel.current += (target - snowLevel.current) * 0.08;
    snowMaterial.opacity = snowLevel.current * 0.72;
    snowMaterial.emissiveIntensity = snowSheenIntensity(engine?.clock.time.minuteOfDay ?? 0, snowLevel.current);
    const mesh = snowRef.current;
    if (mesh) mesh.visible = snowLevel.current > 0.01;

    const courtyardTarget = climate?.surfaces?.courtyard.coverage ?? 0;
    courtyardLevel.current += (courtyardTarget - courtyardLevel.current) * 0.08;
    courtyardMaterial.opacity = courtyardLevel.current * 0.78;
    courtyardMaterial.emissiveIntensity = snowSheenIntensity(engine?.clock.time.minuteOfDay ?? 0, courtyardLevel.current);
    const courtyard = courtyardRef.current;
    if (courtyard) courtyard.visible = courtyardLevel.current > 0.01;
  });

  return (
    <>
      <mesh name="ground-top" geometry={geometry} userData={{ reflectOccluder: true }} receiveShadow>
        <meshLambertMaterial color={color} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={snowRef} geometry={geometry} material={snowMaterial} userData={{ reflectOccluder: true }} receiveShadow visible={false} />
      {courtyardQuads.length > 0 && (
        <instancedMesh
          ref={courtyardRef}
          args={[courtyardGeometry, courtyardMaterial, courtyardQuads.length]}
          userData={{ reflectOccluder: true }}
          receiveShadow
          visible={false}
        />
      )}
      <mesh geometry={skirt} userData={{ reflectOccluder: true }}>
        <meshLambertMaterial vertexColors side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={rim} userData={{ reflectOccluder: true }}>
        <meshLambertMaterial color="#8a7a5f" side={THREE.DoubleSide} />
      </mesh>
      {showGrid && (
        <gridHelper
          args={[Math.max(width, depth) * 1.2, 60, "#b8c4b2", "#d4dcd0"]}
          position={[0, 0.001, 0]}
        />
      )}
    </>
  );
}
