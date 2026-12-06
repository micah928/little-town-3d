import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import * as THREE from "three";
import { useEconomyUiStore } from "../../ui/stores/economy-ui-store";
import type { EconomySnapshot } from "../../simulation/economy/economy-types";
import { useSimulationStore } from "../store/useSimulationStore";
import { useTownStore } from "../store/useTownStore";
import {
  ECONOMY_LINE_LIMIT,
  ECONOMY_MARKER_LIMIT,
  buildEconomyOverlay,
  type EconomyLayerState,
  type EconomyLine,
  type EconomyMarker,
} from "./economy-overlay-data";

/** Snapshots are polled off the frame loop: the economy only changes on its minute tick. */
const REFRESH_MS = 500;

/**
 * Economy map layers: one InstancedMesh for the business / stock / shortage /
 * production / customer markers and one LineSegments for restock routes. The
 * store flags are the only input besides the snapshot, so a layer can be
 * switched off without touching the simulation.
 */
export function EconomyOverlay(): ReactElement {
  const businesses = useEconomyUiStore((state) => state.showBusinesses);
  const stock = useEconomyUiStore((state) => state.showStock);
  const procurement = useEconomyUiStore((state) => state.showProcurement);
  const production = useEconomyUiStore((state) => state.showProduction);
  const goodsFlow = useEconomyUiStore((state) => state.showGoodsFlow);
  const customers = useEconomyUiStore((state) => state.showCustomers);
  const shortages = useEconomyUiStore((state) => state.showShortages);
  const world = useTownStore((state) => state.world);

  const layers = useMemo<EconomyLayerState>(
    () => ({ businesses, stock, procurement, production, goodsFlow, customers, shortages }),
    [businesses, stock, procurement, production, goodsFlow, customers, shortages]
  );

  const [snapshot, setSnapshot] = useState<EconomySnapshot | null>(null);

  const geometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }),
    []
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );

  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const lineRef = useRef<THREE.LineSegments | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colour = useMemo(() => new THREE.Color(), []);
  const lineBuffer = useMemo(() => new Float32Array(ECONOMY_LINE_LIMIT * 6), []);

  useEffect(() => {
    const refresh = (): void => {
      const current = useSimulationStore.getState().simulation;
      const next = current ? current.engine.economySnapshot() : null;
      setSnapshot(next);
    };
    refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const data = useMemo(
    () => (snapshot ? buildEconomyOverlay(snapshot, world.buildings, layers) : { markers: [], lines: [] }),
    [snapshot, world, layers]
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const count = Math.min(data.markers.length, ECONOMY_MARKER_LIMIT);
    for (let index = 0; index < count; index += 1) {
      const marker = data.markers[index] as EconomyMarker;
      dummy.position.set(marker.x, marker.y + marker.height / 2, marker.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1.1, marker.height, 1.1);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      colour.set(marker.color);
      mesh.setColorAt(index, colour);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    const lineMesh = lineRef.current;
    if (!lineMesh) return;
    const lines = data.lines.slice(0, ECONOMY_LINE_LIMIT);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index] as EconomyLine;
      const offset = index * 6;
      lineBuffer[offset] = line.x1;
      lineBuffer[offset + 1] = line.y1;
      lineBuffer[offset + 2] = line.z1;
      lineBuffer[offset + 3] = line.x2;
      lineBuffer[offset + 4] = line.y2;
      lineBuffer[offset + 5] = line.z2;
    }
    const attribute = lineMesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    attribute.needsUpdate = true;
    lineMesh.geometry.setDrawRange(0, lines.length * 2);
  }, [data, dummy, colour, lineBuffer]);

  return (
    <>
      <instancedMesh
        ref={meshRef}
        name="economy-markers"
        args={[geometry, material, ECONOMY_MARKER_LIMIT]}
        frustumCulled={false}
      />
      <lineSegments ref={lineRef} name="economy-lines" frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[lineBuffer, 3]} usage={THREE.DynamicDrawUsage} />
        </bufferGeometry>
        <lineBasicMaterial color="#d8a75a" transparent opacity={0.75} depthWrite={false} />
      </lineSegments>
    </>
  );
}
