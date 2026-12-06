import { useEffect, useMemo, useRef, type ReactElement } from "react";
import * as THREE from "three";
import { useSimulationStore } from "../store/useSimulationStore";
import {
  MAX_CARGO_CRATES,
  cargoFacilitySlots,
  layoutCargoCrates,
  type CargoLoadRow,
} from "./cargo-stack-layout";

const CRATE_COLOR = "#a9834f";
/** The summary is polled off the frame loop: cargo changes on the logistics tick. */
const REFRESH_MS = 350;

/**
 * Crate stacks sitting at every port facility. One InstancedMesh for the whole
 * town; instance matrices are rewritten only when the port summary changed, and
 * nothing is allocated per frame.
 */
export function PortCargoRenderer(): ReactElement {
  const simulation = useSimulationStore((state) => state.simulation);
  const plan = useMemo(
    () => (simulation ? cargoFacilitySlots(simulation.transport.ports.facilities) : []),
    [simulation]
  );

  const geometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ color: CRATE_COLOR, roughness: 0.92, metalness: 0 }),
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
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const lastSignature = useRef("");

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    lastSignature.current = "";
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;

    const refresh = (): void => {
      const current = useSimulationStore.getState().simulation;
      const summary = current ? current.engine.transportSummary() : null;
      const loads = new Map<string, CargoLoadRow>();
      let signature = "";
      for (const port of summary ? summary.ports : []) {
        loads.set(port.id, { stackCount: port.stackCount, storedWeight: port.storedWeight });
        signature += port.id + ":" + port.stackCount + ":" + Math.round(port.storedWeight * 10) + ";";
      }
      if (summary && signature === lastSignature.current) return;
      lastSignature.current = signature;

      const crates = layoutCargoCrates(plan, loads);
      const count = Math.min(crates.length, MAX_CARGO_CRATES);
      for (let index = 0; index < count; index += 1) {
        const crate = crates[index];
        dummy.position.set(crate.x, crate.y, crate.z);
        dummy.rotation.set(0, crate.yaw, 0);
        dummy.scale.set(crate.width, crate.height, crate.depth);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    };

    refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [plan, dummy]);

  return (
    <instancedMesh
      ref={meshRef}
      name="port-cargo"
      args={[geometry, material, MAX_CARGO_CRATES]}
      frustumCulled={false}
    />
  );
}
