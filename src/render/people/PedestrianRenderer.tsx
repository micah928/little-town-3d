import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import { useFrame } from "@react-three/fiber";
import type { PedestrianTransform } from "../../simulation/pedestrians/pedestrian-types";
import { useSimulationStore } from "../store/useSimulationStore";
import { PedestrianBatches, pedestrianAnimationClock, type PedestrianPartBatch } from "./pedestrian-batches";
import { PedestrianFarBatches } from "./pedestrian-far";
import {
  DEFAULT_PEDESTRIAN_LOD_BANDS,
  PEDESTRIAN_HIDDEN_LOD,
  countLods,
  lodForDistance,
  type PedestrianLodCounts,
} from "./pedestrian-lod";
import { selectPedestrianAt } from "./pedestrian-picking";
import { CrowdHeatmap } from "./CrowdHeatmap";

const MIN_CAPACITY = 256;
const NO_TRANSFORMS: readonly PedestrianTransform[] = [];

/**
 * A thin vermilion ring marks the resident picked in the roster, so the framed
 * walker is identifiable even among a dense crowd. R3F owns and disposes the
 * ring geometry and material with the component.
 */
function SelectedResidentRing() {
  const selectedId = useSimulationStore((state) => state.selectedResidentId);
  const ring = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const mesh = ring.current;
    if (!mesh) return;
    const transform = selectedId
      ? useSimulationStore.getState().simulation?.engine.pedestrianTransform(selectedId)
      : undefined;
    if (!transform) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    mesh.position.set(transform.position.x, transform.position.y + 0.04, transform.position.z);
    mesh.scale.setScalar(1 + Math.sin(state.clock.elapsedTime * 3.2) * 0.06);
  });

  return (
    <mesh ref={ring} rotation-x={-Math.PI / 2} renderOrder={3} visible={false}>
      <ringGeometry args={[0.5, 0.72, 32]} />
      <meshBasicMaterial
        color="#9b3b28"
        transparent
        opacity={0.78}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

/** Round up to a power of two so a growing town reallocates buffers a handful of times. */
function nextCapacity(needed: number): number {
  let capacity = MIN_CAPACITY;
  while (capacity < needed) capacity *= 2;
  return capacity;
}

interface LodDebug {
  counts: PedestrianLodCounts;
  farDrawn: { silhouette: number; card: number };
  /** Residents in transit this frame; the rest are indoors at home or at work. */
  moving: number;
}

declare global {
  interface Window {
    __ltLod?: LodDebug;
  }
}

/**
 * Instanced Northern-Song pedestrians, four levels of detail. L0/L1 share the
 * nine-part rig (L1 drops the shoulder pole), L2 is one silhouette mesh and L3
 * is a two-triangle impostor card; the watched resident is always L0. Positions
 * come from the simulation every frame; pose, colours, LOD and picking stay in
 * the render layer, and useFrame never touches React state.
 */
export function PedestrianRenderer() {
  const population = useSimulationStore((state) => state.rows.length);
  const capacity = nextCapacity(population + 1);
  const batches = useMemo(() => new PedestrianBatches(capacity), [capacity]);
  const far = useMemo(() => new PedestrianFarBatches(capacity), [capacity]);
  const levels = useMemo(() => new Uint8Array(capacity), [capacity]);
  const weatherClock = useMemo(() => ({ seconds: 0, level: 0 }), []);

  useEffect(() => {
    batches.retain();
    far.retain();
    return () => {
      batches.release();
      far.release();
    };
  }, [batches, far]);

  // Only the robe and the head carry the click handler: R3F raycasts every
  // handler-bearing object on each pointer event, so two batches (2 x live
  // instances) instead of nine keeps picking cheap with a thousand residents.
  const handlers = useMemo(
    () =>
      batches.parts.map((part: PedestrianPartBatch) =>
        part.id === "body" || part.id === "head"
          ? (event: ThreeEvent<MouseEvent>) => {
              event.stopPropagation();
              if (event.instanceId === undefined) return;
              selectPedestrianAt(event.instanceId, part.instancesPerPerson, (slot) =>
                batches.personIndexAtSlot(slot)
              );
            }
          : undefined
      ),
    [batches]
  );

  useFrame((state, delta) => {
    const store = useSimulationStore.getState();
    const simulation = store.simulation;
    const camera = state.camera.position;
    // The simulation keeps the watched ground at the fine update band and lets the
    // rest of the city drop cadence; it only needs to know where the camera looks.
    simulation?.pedestrians.setViewFocus({ x: camera.x, z: camera.z });
    const transforms = simulation?.engine.pedestrianTransforms() ?? NO_TRANSFORMS;
    const seconds = pedestrianAnimationClock.advance(delta);

    const selectedId = store.selectedResidentId;
    let selectedIndex = -1;
    let moving = 0;
    for (let i = 0; i < transforms.length && i < levels.length; i++) {
      const transform = transforms[i];
      if (transform.walking) moving += 1;
      if (transform.residentId === selectedId) {
        levels[i] = 0;
        selectedIndex = i;
        continue;
      }
      const dx = transform.position.x - camera.x;
      const dy = transform.position.y - camera.y;
      const dz = transform.position.z - camera.z;
      const lod = lodForDistance(Math.sqrt(dx * dx + dy * dy + dz * dz), DEFAULT_PEDESTRIAN_LOD_BANDS);
      levels[i] = lod === PEDESTRIAN_HIDDEN_LOD ? 255 : lod;
    }

    // Sample the sky four times a second: umbrellas fade in with the shower.
    weatherClock.seconds += delta;
    if (weatherClock.seconds >= 0.25) {
      weatherClock.seconds = 0;
      const engine = simulation?.engine;
      const sky = engine?.weather.stateAt(engine.clock.totalMinutes);
      weatherClock.level = sky && sky.type.includes("rain") ? sky.intensity : 0;
      batches.setRain(weatherClock.level);
    }
    batches.update(transforms, state.camera as THREE.PerspectiveCamera, seconds, delta, { levels, selectedIndex });
    far.update(transforms, levels, seconds, delta);
    window.__ltLod = {
      counts: countLods(levels, transforms.length),
      farDrawn: far.counts(),
      moving,
    };
  });

  return (
    <group name="pedestrians">
      {batches.parts.map((part, index) => (
        <primitive key={part.id} object={part.mesh} onClick={handlers[index]} />
      ))}
      <primitive object={batches.umbrella} />
      <primitive object={far.silhouette} />
      <primitive object={far.card} />
      <SelectedResidentRing />
      <CrowdHeatmap />
    </group>
  );
}
