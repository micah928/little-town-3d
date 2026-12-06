import { useEffect, useMemo, useRef } from "react";
import type { ReactElement } from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import { useFrame } from "@react-three/fiber";
import type { BoatTransform } from "../../simulation/boats/boat-types";
import type { BoatType } from "../../world/boats/boat-presets";
import { useTransportUiStore } from "../../ui/stores/transport-ui-store";
import { selectBoatInScene } from "../../ui/shell/scene-selection";
import { useSimulationStore } from "../store/useSimulationStore";
import { BoatBatches, boatAnimationClock, type BoatPartBatch } from "./boat-batches";
import { BOAT_CAPACITY, BOAT_WATERLINE_Y } from "./boat-parts";
import { selectBoatAt } from "./boat-picking";

const NO_TRANSFORMS: readonly BoatTransform[] = [];

/** Selection halo sized to each hull, drawn on the waterline. */
const RING_RADIUS: Record<BoatType, number> = {
  caochuan: 4,
  freighter: 3.5,
  passenger: 3.3,
  combo: 3.4,
  pleasure: 2.6,
  fishing: 2.2,
};

function SelectedBoatRing(): ReactElement {
  const ring = useRef<THREE.Mesh>(null);
  const selectedBoatId = useTransportUiStore((state) => state.selectedBoatId);

  useFrame((state) => {
    const mesh = ring.current;
    if (!mesh) return;
    if (!selectedBoatId) {
      mesh.visible = false;
      return;
    }
    const boat = useSimulationStore.getState().simulation?.engine.boatTransform(selectedBoatId);
    if (!boat) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    mesh.position.set(
      boat.position.x,
      boat.position.y + BOAT_WATERLINE_Y + 0.015,
      boat.position.z,
    );
    const pulse = 1 + Math.sin(state.clock.elapsedTime * 2.2) * 0.03;
    mesh.scale.setScalar(RING_RADIUS[boat.type] * pulse);
  });

  return (
    <mesh ref={ring} rotation-x={-Math.PI / 2} renderOrder={2} visible={false}>
      <ringGeometry args={[0.82, 1, 48]} />
      <meshBasicMaterial
        color="#9b3b28"
        transparent
        opacity={0.72}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

/**
 * Instanced Northern-Song river boats. Positions, heading, mast extension,
 * cargo and crew come from the simulation every frame; pose, oar stroke and
 * picking stay in the render layer, and useFrame never touches React state.
 */
export function BoatRenderer(): ReactElement {
  const batches = useMemo(() => new BoatBatches(BOAT_CAPACITY), []);

  useEffect(() => {
    batches.retain();
    return () => batches.release();
  }, [batches]);

  // Only the hull and the cabin carry the click handler: R3F raycasts every
  // handler-bearing object on each pointer event, so two batches keeps picking
  // cheap while the fleet stays small.
  const handlers = useMemo(
    () =>
      batches.parts.map((part: BoatPartBatch) =>
        part.id === "hull" || part.id === "cabin"
          ? (event: ThreeEvent<MouseEvent>) => {
              event.stopPropagation();
              if (event.instanceId === undefined) return;
              const boatId = selectBoatAt(event.instanceId);
              if (boatId) selectBoatInScene(boatId);
            }
          : undefined
      ),
    [batches]
  );

  useFrame((state, delta) => {
    const transforms = useSimulationStore.getState().simulation?.engine.boatTransforms() ?? NO_TRANSFORMS;
    const seconds = boatAnimationClock.advance(delta);
    batches.update(transforms, state.camera.position, seconds, delta);
  });

  return (
    <group name="boats">
      {batches.parts.map((part, index) => (
        <primitive key={part.id} object={part.mesh} onClick={handlers[index]} dispose={null} />
      ))}
      <SelectedBoatRing />
    </group>
  );
}
