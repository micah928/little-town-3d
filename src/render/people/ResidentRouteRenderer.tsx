import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useSimulationStore } from "../store/useSimulationStore";
import { usePedestrianUiStore } from "../../ui/stores/pedestrian-ui-store";

const MAX_POINTS = 512;
const ROUTE_COLOR = "#3f6f8f";
const DONE_COLOR = "#8a5a2b";
const ORIGIN_COLOR = "#6d7f5a";
const TARGET_COLOR = "#a4482f";

interface RouteBuffers {
  remaining: THREE.Line;
  travelled: THREE.Line;
  origin: THREE.Mesh;
  target: THREE.Mesh;
}

function lineWithColor(color: string): THREE.Line {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(MAX_POINTS * 3);
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setDrawRange(0, 0);
  const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
  const line = new THREE.Line(geometry, material);
  line.frustumCulled = false;
  line.visible = false;
  return line;
}

function marker(color: string, radius: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 12, 8),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })
  );
  mesh.visible = false;
  return mesh;
}

/** Copy a run of path points into a line buffer and set its draw range. */
function fill(line: THREE.Line, points: { x: number; y: number; z: number }[], from: number, to: number): number {
  const attribute = line.geometry.getAttribute("position") as THREE.BufferAttribute;
  const array = attribute.array as Float32Array;
  let cursor = 0;
  for (let index = from; index <= to && cursor < MAX_POINTS; index += 1) {
    const point = points[index];
    if (!point) break;
    array[cursor * 3] = point.x;
    array[cursor * 3 + 1] = point.y + 0.06;
    array[cursor * 3 + 2] = point.z;
    cursor += 1;
  }
  attribute.needsUpdate = true;
  line.geometry.setDrawRange(0, cursor);
  line.visible = cursor > 1;
  return cursor;
}

/**
 * The selected resident's route: walked part in ochre, remaining part in blue,
 * plus origin and destination markers. Rebuilt only when the path changes, so
 * the frame loop stays allocation free.
 */
export function ResidentRouteRenderer() {
  const buffers = useMemo<RouteBuffers>(
    () => ({
      remaining: lineWithColor(ROUTE_COLOR),
      travelled: lineWithColor(DONE_COLOR),
      origin: marker(ORIGIN_COLOR, 0.42),
      target: marker(TARGET_COLOR, 0.5),
    }),
    []
  );
  const pathId = useRef<string | null>(null);
  const meshes = useMemo(() => [buffers.remaining, buffers.travelled, buffers.origin, buffers.target], [buffers]);

  useEffect(
    () => () => {
      for (const object of meshes) {
        object.geometry.dispose();
        const material = object.material as THREE.Material;
        material.dispose();
      }
    },
    [meshes]
  );

  useFrame(() => {
    const store = useSimulationStore.getState();
    const engine = store.simulation?.engine;
    const residentId = store.selectedResidentId;
    const routeVisible = usePedestrianUiStore.getState().routeVisible;
    const path = engine && residentId && routeVisible ? engine.navigationPathFor(residentId) : undefined;
    const view = engine && residentId && routeVisible ? engine.navigationView(residentId) : undefined;

    if (!path || path.points.length < 2) {
      pathId.current = null;
      for (const object of meshes) object.visible = false;
      return;
    }

    if (path.id !== pathId.current) {
      pathId.current = path.id;
      fill(buffers.remaining, path.points, 0, path.points.length - 1);
      const first = path.points[0];
      const last = path.points[path.points.length - 1];
      buffers.origin.position.set(first.x, first.y + 0.3, first.z);
      buffers.target.position.set(last.x, last.y + 0.4, last.z);
      buffers.origin.visible = true;
      buffers.target.visible = true;
    }

    const travelled = view?.progress ?? 0;
    const split = Math.max(0, Math.min(path.points.length - 1, Math.round(travelled * (path.points.length - 1))));
    fill(buffers.travelled, path.points, 0, split);
    const remaining = fill(buffers.remaining, path.points, split, path.points.length - 1);
    buffers.remaining.visible = remaining > 1;
  });

  return (
    <group name="resident-route">
      {meshes.map((object, index) => (
        <primitive key={index} object={object} />
      ))}
    </group>
  );
}
