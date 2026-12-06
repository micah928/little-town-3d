import * as THREE from "three";
import type { CharacterPreset, PedestrianTransform } from "../../simulation/pedestrians/pedestrian-types";
import { PedestrianBatches } from "../people/pedestrian-batches";
import { buildWalkerGeometry } from "./crowd-bench-geometry";
import { createCrowdBodyMaterial, createCrowdImpostorMaterial } from "./crowd-bench-materials";

export type CrowdBenchMode = "parts" | "gpu" | "impostor";

export interface CrowdBenchTiming {
  mode: CrowdBenchMode;
  count: number;
  updateMs: number;
  trianglesPerPerson: number;
}

const PRESETS: readonly CharacterPreset[] = [
  "resident",
  "merchant",
  "assistant",
  "carpenter",
  "boatman",
  "porter",
  "child",
  "elder",
  "scholar",
  "monk",
];
const TINTS = ["#c9b08a", "#8fa8c8", "#c88f8f", "#9fb894", "#b49ad0", "#d0b46a"].map(
  (hex) => new THREE.Color(hex)
);

/** One deterministic walker: an ellipse, a speed and a body size. */
interface WalkerPlan {
  radius: number;
  speed: number;
  phase: number;
  height: number;
  girth: number;
  tint: THREE.Color;
}

function plan(count: number): WalkerPlan[] {
  const walkers: WalkerPlan[] = [];
  for (let i = 0; i < count; i++) {
    walkers.push({
      radius: 10 + (i % 41) * 1.35,
      speed: 0.1 + (i % 7) * 0.018,
      phase: (i * 2.399963) % (Math.PI * 2),
      height: 0.9 + ((i % 5) * 0.05),
      girth: 0.85 + ((i % 3) * 0.08),
      tint: TINTS[i % TINTS.length],
    });
  }
  return walkers;
}

export interface CrowdBenchState {
  readonly object: THREE.Object3D;
  frame(deltaSeconds: number, cameraPosition: THREE.Vector3): void;
  dispose(): void;
  timing(): CrowdBenchTiming;
}

function publish(timing: CrowdBenchTiming): void {
  (globalThis as unknown as { __benchTiming?: CrowdBenchTiming }).__benchTiming = timing;
}

/** Nine instanced part meshes posed on the CPU, exactly like the running town. */
function createPartsState(count: number, walkers: WalkerPlan[]): CrowdBenchState {
  const batches = new PedestrianBatches(count);
  const group = new THREE.Group();
  for (const part of batches.parts) group.add(part.mesh);
  const transforms: PedestrianTransform[] = walkers.map((_, i) => ({
    residentId: "bench-" + i,
    position: { x: 0, y: 0, z: 0 },
    rotation: 0,
    velocity: 0,
    walking: false,
    animationPhase: i * 0.7,
    movementState: "standing",
    characterPreset: PRESETS[i % PRESETS.length],
  }));
  let seconds = 0;
  let ema = 0;
  let timing: CrowdBenchTiming = { mode: "parts", count, updateMs: 0, trianglesPerPerson: 0 };

  return {
    object: group,
    frame(deltaSeconds, cameraPosition) {
      const started = performance.now();
      seconds += deltaSeconds;
      for (let i = 0; i < transforms.length; i++) {
        const walker = walkers[i];
        const angle = seconds * walker.speed + walker.phase;
        const transform = transforms[i];
        transform.position.x = Math.cos(angle) * walker.radius;
        transform.position.z = Math.sin(angle) * walker.radius * 0.78;
        transform.rotation = Math.atan2(-Math.sin(angle), Math.cos(angle) * 0.78);
        transform.velocity = 1.2;
        transform.walking = true;
        transform.animationPhase += 1.2 * deltaSeconds * 2.1;
      }
      batches.update(transforms, cameraPosition, seconds, deltaSeconds);
      const elapsed = performance.now() - started;
      ema = ema === 0 ? elapsed : ema * 0.9 + elapsed * 0.1;
      publish({ mode: "parts", count, updateMs: ema, trianglesPerPerson: 0 });
    },
    dispose() {
      for (const part of batches.parts) group.remove(part.mesh);
      batches.dispose();
    },
    timing() {
      return timing;
    },
  };
}

function instancedAttribute(array: Float32Array, itemSize: number, dynamic: boolean): THREE.InstancedBufferAttribute {
  const attribute = new THREE.InstancedBufferAttribute(array, itemSize);
  if (dynamic) attribute.setUsage(THREE.DynamicDrawUsage);
  return attribute;
}

/** One merged body per person, posed entirely in the vertex shader. */
function createGpuState(count: number, walkers: WalkerPlan[]): CrowdBenchState {
  const walker = buildWalkerGeometry();
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = walker.geometry.index;
  geometry.setAttribute("position", walker.geometry.getAttribute("position"));
  geometry.setAttribute("normal", walker.geometry.getAttribute("normal"));
  geometry.setAttribute("aPartColor", walker.geometry.getAttribute("aPartColor"));
  geometry.setAttribute("aPivot", walker.geometry.getAttribute("aPivot"));
  geometry.setAttribute("aAngle", walker.geometry.getAttribute("aAngle"));

  const positions = new Float32Array(count * 3);
  const facings = new Float32Array(count * 2);
  const swings = new Float32Array(count * 4);
  const bodies = new Float32Array(count * 2);
  const tints = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    bodies[i * 2] = walkers[i].height;
    bodies[i * 2 + 1] = walkers[i].girth;
    tints[i * 3] = walkers[i].tint.r;
    tints[i * 3 + 1] = walkers[i].tint.g;
    tints[i * 3 + 2] = walkers[i].tint.b;
  }
  const aPos = instancedAttribute(positions, 3, true);
  const aFacing = instancedAttribute(facings, 2, true);
  const aSwing = instancedAttribute(swings, 4, true);
  geometry.setAttribute("aPos", aPos);
  geometry.setAttribute("aFacing", aFacing);
  geometry.setAttribute("aSwing", aSwing);
  geometry.setAttribute("aBody", instancedAttribute(bodies, 2, false));
  geometry.setAttribute("aTint", instancedAttribute(tints, 3, false));
  geometry.instanceCount = count;

  const material = createCrowdBodyMaterial();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = "crowd-bench-gpu";

  let seconds = 0;
  let ema = 0;
  const timing: CrowdBenchTiming = {
    mode: "gpu",
    count,
    updateMs: 0,
    trianglesPerPerson: walker.stats.triangles,
  };

  return {
    object: mesh,
    frame(deltaSeconds) {
      const started = performance.now();
      seconds += deltaSeconds;
      for (let i = 0; i < count; i++) {
        const walkerPlan = walkers[i];
        const angle = seconds * walkerPlan.speed + walkerPlan.phase;
        const x = Math.cos(angle) * walkerPlan.radius;
        const z = Math.sin(angle) * walkerPlan.radius * 0.78;
        positions[i * 3] = x;
        positions[i * 3 + 1] = 0;
        positions[i * 3 + 2] = z;
        const heading = Math.atan2(-Math.sin(angle), Math.cos(angle) * 0.78);
        facings[i * 2] = Math.cos(heading);
        facings[i * 2 + 1] = Math.sin(heading);
        const swing = Math.sin(seconds * 4.2 + walkerPlan.phase) * 0.9;
        swings[i * 4] = Math.sin(0.55 * swing);
        swings[i * 4 + 1] = Math.cos(0.55 * swing);
        swings[i * 4 + 2] = Math.sin(0.45 * swing);
        swings[i * 4 + 3] = Math.cos(0.45 * swing);
      }
      aPos.needsUpdate = true;
      aFacing.needsUpdate = true;
      aSwing.needsUpdate = true;
      const elapsed = performance.now() - started;
      ema = ema === 0 ? elapsed : ema * 0.9 + elapsed * 0.1;
      timing.updateMs = ema;
      publish(timing);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      walker.geometry.dispose();
    },
    timing() {
      return timing;
    },
  };
}

/** Two triangles per person, drawn as a camera-facing card. */
function createImpostorState(count: number, walkers: WalkerPlan[]): CrowdBenchState {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);

  const positions = new Float32Array(count * 3);
  const strides = new Float32Array(count);
  const bodies = new Float32Array(count * 2);
  const tints = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    bodies[i * 2] = walkers[i].height;
    bodies[i * 2 + 1] = walkers[i].girth;
    strides[i] = 0.9;
    tints[i * 3] = walkers[i].tint.r;
    tints[i * 3 + 1] = walkers[i].tint.g;
    tints[i * 3 + 2] = walkers[i].tint.b;
  }
  const aPos = instancedAttribute(positions, 3, true);
  const aStride = instancedAttribute(strides, 1, true);
  geometry.setAttribute("aPos", aPos);
  geometry.setAttribute("aStride", aStride);
  geometry.setAttribute("aBody", instancedAttribute(bodies, 2, false));
  geometry.setAttribute("aTint", instancedAttribute(tints, 3, false));
  geometry.instanceCount = count;

  const material = createCrowdImpostorMaterial();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = "crowd-bench-impostor";

  let seconds = 0;
  let ema = 0;
  const timing: CrowdBenchTiming = { mode: "impostor", count, updateMs: 0, trianglesPerPerson: 2 };

  return {
    object: mesh,
    frame(deltaSeconds) {
      const started = performance.now();
      seconds += deltaSeconds;
      for (let i = 0; i < count; i++) {
        const walkerPlan = walkers[i];
        const angle = seconds * walkerPlan.speed + walkerPlan.phase;
        positions[i * 3] = Math.cos(angle) * walkerPlan.radius;
        positions[i * 3 + 1] = 0;
        positions[i * 3 + 2] = Math.sin(angle) * walkerPlan.radius * 0.78;
      }
      aPos.needsUpdate = true;
      const elapsed = performance.now() - started;
      ema = ema === 0 ? elapsed : ema * 0.9 + elapsed * 0.1;
      timing.updateMs = ema;
      publish(timing);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
    timing() {
      return timing;
    },
  };
}

export function createCrowdBenchState(mode: CrowdBenchMode, count: number): CrowdBenchState {
  const walkers = plan(count);
  if (mode === "parts") return createPartsState(count, walkers);
  if (mode === "impostor") return createImpostorState(count, walkers);
  return createGpuState(count, walkers);
}
