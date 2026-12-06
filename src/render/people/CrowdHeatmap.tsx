import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useSimulationStore } from "../store/useSimulationStore";
import { usePedestrianUiStore } from "../../ui/stores/pedestrian-ui-store";
import { binCrowd, heatIntensity } from "./crowd-heatmap";

const CAPACITY = 512;
const CELL_SIZE = 10;
/** Seconds between rebuilds; the map is a map, not an animation. */
const REFRESH_SECONDS = 0.5;
const COLD = new THREE.Color("#8ed17a");
const HOT = new THREE.Color("#e8402a");

/**
 * Where the crowd stands, as translucent ground plates.
 *
 * Rebuilt twice a second from live walker positions; the instance buffers are
 * allocated once and only their matrices and colours are rewritten, so turning
 * the overlay on never adds per-frame allocation.
 */
export function CrowdHeatmap() {
  const visible = usePedestrianUiStore((state) => state.showHeatmap);
  const geometry = useMemo(() => new THREE.BoxGeometry(1, 0.03, 1), []);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        toneMapped: false,
        vertexColors: false,
      }),
    [],
  );
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colour = useMemo(() => new THREE.Color(), []);
  const elapsed = useRef(0);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((_, delta) => {
    const target = mesh.current;
    if (!visible || !target) return;
    elapsed.current += delta;
    if (elapsed.current < REFRESH_SECONDS) return;
    elapsed.current = 0;
    const transforms = useSimulationStore.getState().simulation?.engine.pedestrianTransforms() ?? [];
    const cells = binCrowd(transforms, CELL_SIZE).slice(0, CAPACITY);
    const max = cells[0]?.count ?? 0;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      dummy.position.set(cell.x, 0.4, cell.z);
      dummy.scale.set(CELL_SIZE * 0.96, 1, CELL_SIZE * 0.96);
      dummy.updateMatrix();
      target.setMatrixAt(i, dummy.matrix);
      colour.copy(COLD).lerp(HOT, heatIntensity(cell.count, max));
      target.setColorAt(i, colour);
    }
    target.count = cells.length;
    target.visible = cells.length > 0;
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
  });

  if (!visible) return null;
  return (
    <instancedMesh
      ref={mesh}
      name="crowd-heatmap"
      args={[geometry, material, CAPACITY]}
      frustumCulled={false}
    />
  );
}
