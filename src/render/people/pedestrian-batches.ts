import * as THREE from "three";
import type { CharacterPreset, PedestrianTransform } from "../../simulation/pedestrians/pedestrian-types";
import {
  PEDESTRIAN_COLORS,
  PEDESTRIAN_HIDE_DISTANCE,
  PEDESTRIAN_MATERIAL,
  PEDESTRIAN_PARTS,
  PEDESTRIAN_RIG,
  type PedestrianColorSlot,
  type PedestrianPartId,
} from "./pedestrian-parts";
import { PEDESTRIAN_PRESETS } from "./pedestrian-presets";
import { pedestrianInstanceRegistry } from "./pedestrian-picking";
import {
  PEDESTRIAN_POSES,
  blendPose,
  poseForTransform,
  type PedestrianPose,
  type PedestrianPoseId,
} from "./pedestrian-poses";

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const ONE = new THREE.Vector3(1, 1, 1);
/** Parked far below the town instead of scaling to zero, which keeps normals sane. */
const HIDDEN_MATRIX = new THREE.Matrix4().makeTranslation(0, -1000, 0);
/**
 * Oilcloth umbrella: an eight-sided canopy over a thin shaft. One instance per
 * walker in the rain, so a thousand umbrellas cost one draw call, not a thousand.
 */
const UMBRELLA_GEOMETRY = (() => {
  const canopy = new THREE.ConeGeometry(0.58, 0.26, 8, 1, true);
  canopy.translate(0, 1.62, 0);
  const shaft = new THREE.CylinderGeometry(0.018, 0.018, 0.95, 5);
  shaft.translate(0, 1.12, 0);
  const merged = new THREE.BufferGeometry();
  const positions: number[] = [];
  const normals: number[] = [];
  for (const source of [canopy, shaft]) {
    const nonIndexed = source.index ? source.toNonIndexed() : source;
    positions.push(...nonIndexed.attributes.position.array);
    normals.push(...nonIndexed.attributes.normal.array);
  }
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  canopy.dispose();
  shaft.dispose();
  return merged;
})();
const UMBRELLA_MATERIAL = new THREE.MeshStandardMaterial({
  color: "#3f4a4d",
  roughness: 0.86,
  metalness: 0.02,
  flatShading: true,
});
const MAX_STEP_SECONDS = 0.1;
/** Levels 2 and 3 belong to PedestrianFarBatches; the rig writes nothing for them. */
const FIRST_FAR_LEVEL = 2;
/** Screen-edge slack for per-person frustum culling: hats and poles overhang. */
const CULL_MARGIN = 1.25;
/** Anything closer than this is behind the lens or inside the near plane. */
const CULL_NEAR = 0.6;
const NONE_LEVEL = 255;
/** Seconds for one pose to fade into the next. */
export const POSE_BLEND_SECONDS = 0.35;

/**
 * Renderer-side animation clock for stage 7. When walk animation moves to the
 * GPU, keep instanceMatrix as the bind pose and feed this clock (or its phase)
 * through an instanced attribute plus an onBeforeCompile uniform instead of the
 * CPU pose loop in PedestrianBatches.update.
 */
export class PedestrianAnimationClock {
  private scaleValue = 1;
  private elapsedSeconds = 0;

  setTimeScale(scale: number): void {
    this.scaleValue = Number.isFinite(scale) ? Math.max(0, scale) : 1;
  }

  get timeScale(): number {
    return this.scaleValue;
  }

  get seconds(): number {
    return this.elapsedSeconds;
  }

  advance(deltaSeconds: number): number {
    const step = Math.min(Math.max(deltaSeconds, 0), MAX_STEP_SECONDS);
    this.elapsedSeconds += step * this.scaleValue;
    return this.elapsedSeconds;
  }
}

export const pedestrianAnimationClock = new PedestrianAnimationClock();

export interface PedestrianPartBatch {
  id: PedestrianPartId;
  mesh: THREE.InstancedMesh;
  instancesPerPerson: number;
  colorSlot: PedestrianColorSlot;
}

/** Per-person detail assignment computed by the renderer each frame. */
export interface PedestrianLodInput {
  /** 0–3 for a level, 255 when the resident is not drawn at all. */
  levels: Uint8Array;
  /** The watched resident always renders at L0, however far the camera is. */
  selectedIndex: number;
}

/**
 * Owns the nine instanced part meshes and writes every pedestrian's matrices
 * once per frame. Only L0/L1 residents are written: their instances are packed
 * to the front of each buffer and the mesh count stops after them, so a thousand
 * mid-distance residents cost the rig nothing at all. Geometry and material are
 * module level; only the buffers belong to an instance of this class.
 */
export class PedestrianBatches {
  readonly capacity: number;
  readonly parts: readonly PedestrianPartBatch[];

  private readonly amplitude: Float32Array;
  private readonly presetAt: (CharacterPreset | null)[];
  private readonly poseAt: PedestrianPose[];
  private readonly poseTarget: PedestrianPoseId[];
  private readonly poseFrom: PedestrianPose[];
  private readonly poseBlend: Float32Array;
  /** person index -> packed instance slot, and back again. */
  private readonly slotOf: Int32Array;
  private readonly slotPerson: Int32Array;
  private readonly slotPreset: (CharacterPreset | null)[];
  private readonly root = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly out = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  readonly umbrella: THREE.InstancedMesh;
  private rainLevel = 0;
  private readonly cullForward = new THREE.Vector3();
  private readonly cullRight = new THREE.Vector3();
  private readonly cullUp = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly tilt = new THREE.Quaternion();
  private nearCount = 0;
  private retainCount = 0;
  private disposeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(capacity: number) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.amplitude = new Float32Array(this.capacity);
    this.presetAt = new Array<CharacterPreset | null>(this.capacity).fill(null);
    this.poseAt = new Array(this.capacity).fill(null).map(() => ({ ...PEDESTRIAN_POSES.idle }));
    this.poseFrom = new Array(this.capacity).fill(null).map(() => ({ ...PEDESTRIAN_POSES.idle }));
    this.poseTarget = new Array(this.capacity).fill("idle");
    this.poseBlend = new Float32Array(this.capacity).fill(1);
    this.slotOf = new Int32Array(this.capacity).fill(-1);
    this.slotPerson = new Int32Array(this.capacity).fill(-1);
    this.slotPreset = new Array<CharacterPreset | null>(this.capacity).fill(null);
    this.umbrella = new THREE.InstancedMesh(UMBRELLA_GEOMETRY, UMBRELLA_MATERIAL, this.capacity);
    this.umbrella.count = 0;
    this.umbrella.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.umbrella.frustumCulled = false;
    this.umbrella.castShadow = true;
    this.umbrella.name = "pedestrian-umbrellas";
    this.umbrella.visible = false;
    this.parts = PEDESTRIAN_PARTS.map((spec) => {
      const mesh = new THREE.InstancedMesh(
        spec.geometry,
        PEDESTRIAN_MATERIAL,
        this.capacity * spec.instancesPerPerson
      );
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Instances move every frame; the base geometry bounds mean nothing.
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.name = "pedestrian-" + spec.id;
      return {
        id: spec.id,
        mesh,
        instancesPerPerson: spec.instancesPerPerson,
        colorSlot: spec.colorSlot,
      };
    });
  }

  /** React 18 StrictMode mounts effects twice; a deferred free survives the remount. */
  retain(): void {
    this.retainCount += 1;
    if (this.disposeTimer !== null) {
      clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
  }

  release(): void {
    this.retainCount = Math.max(0, this.retainCount - 1);
    if (this.retainCount > 0 || this.disposeTimer !== null) return;
    this.disposeTimer = setTimeout(() => {
      this.disposeTimer = null;
      if (this.retainCount === 0) this.dispose();
    }, 0);
  }

  /** How wet it is, 0–1; umbrellas only come out above a drizzle. */
  setRain(level: number): void {
    this.rainLevel = Math.max(0, Math.min(1, level));
  }

  /** Packed slot -> person index, for picking. */
  personIndexAtSlot(slot: number): number {
    if (slot < 0 || slot >= this.capacity) return -1;
    return this.slotPerson[slot];
  }

  /** How many residents the rig drew last frame. */
  get drawnCount(): number {
    return this.nearCount;
  }

  /** Current pose of one person, for tests and debug readouts. */
  poseOf(personIndex: number): PedestrianPoseId {
    return this.poseTarget[personIndex] ?? "idle";
  }

  update(
    transforms: readonly PedestrianTransform[],
    camera: THREE.Camera | THREE.Vector3,
    seconds: number,
    deltaSeconds: number,
    lod?: PedestrianLodInput
  ): void {
    const count = Math.min(transforms.length, this.capacity);
    pedestrianInstanceRegistry.sync(transforms);
    this.nearCount = 0;
    if (count === 0) {
      for (const batch of this.parts) batch.mesh.count = 0;
      return;
    }

    // Order mirrors PEDESTRIAN_PARTS above.
    const [body, sash, collar, head, headwear, arms, legs, shoes, burden] = this.parts;
    const step = Math.min(Math.max(deltaSeconds, 0), MAX_STEP_SECONDS);
    const timeScale = pedestrianAnimationClock.timeScale;
    const smoothed = 1 - Math.exp(-step * timeScale * 9);
    const blendStep = step / POSE_BLEND_SECONDS;
    const hideSq = PEDESTRIAN_HIDE_DISTANCE * PEDESTRIAN_HIDE_DISTANCE;
    const eye = (camera as THREE.Camera).isCamera ? (camera as THREE.Camera).position : (camera as THREE.Vector3);
    const camX = eye.x;
    const camY = eye.y;
    const camZ = eye.z;
    // One instance mesh holds the whole crowd, so three's own bounding-sphere test
    // can only keep or drop all of them. Cones are tested per person instead; the
    // margin covers heads and shoulder poles overhanging the screen edge. The crowd
    // benchmark passes a bare position, which leaves culling off.
    const lens = camera as THREE.PerspectiveCamera;
    const cull = lens.isPerspectiveCamera === true;
    let forward = this.cullForward;
    let right = this.cullRight;
    let up = this.cullUp;
    let tanHalf = 0;
    let aspect = 1;
    if (cull) {
      forward.set(0, 0, -1).applyQuaternion(lens.quaternion);
      right.set(1, 0, 0).applyQuaternion(lens.quaternion);
      up.set(0, 1, 0).applyQuaternion(lens.quaternion);
      tanHalf = Math.tan((lens.fov * Math.PI) / 360) * CULL_MARGIN;
      aspect = lens.aspect;
    }
    const levels = lod?.levels;
    const selectedIndex = lod?.selectedIndex ?? -1;
    let colorsDirty = false;
    let slot = 0;

    for (let i = 0; i < count; i++) {
      const transform = transforms[i];

      let level = 0;
      if (levels) {
        level = i === selectedIndex ? 0 : levels[i];
      } else {
        const dx = transform.position.x - camX;
        const dy = transform.position.y - camY;
        const dz = transform.position.z - camZ;
        level = dx * dx + dy * dy + dz * dz > hideSq ? NONE_LEVEL : 0;
      }
      if (level === NONE_LEVEL || level >= FIRST_FAR_LEVEL) {
        this.slotOf[i] = -1;
        continue;
      }
      if (cull && i !== selectedIndex) {
        const dx = transform.position.x - camX;
        const dy = transform.position.y - camY;
        const dz = transform.position.z - camZ;
        const depth = dx * forward.x + dy * forward.y + dz * forward.z;
        if (depth < CULL_NEAR) {
          this.slotOf[i] = -1;
          continue;
        }
        const halfHeight = depth * tanHalf;
        const lateral = Math.abs(dx * right.x + dy * right.y + dz * right.z);
        const vertical = Math.abs(dx * up.x + dy * up.y + dz * up.z);
        if (lateral > halfHeight * aspect || vertical > halfHeight) {
          this.slotOf[i] = -1;
          continue;
        }
      }

      const preset = transform.characterPreset;
      if (this.presetAt[i] !== preset) this.presetAt[i] = preset;
      this.slotOf[i] = slot;
      this.slotPerson[slot] = i;
      if (this.slotPreset[slot] !== preset) {
        this.colorize(slot, preset);
        this.slotPreset[slot] = preset;
        colorsDirty = true;
      }

      const style = PEDESTRIAN_PRESETS[preset] ?? PEDESTRIAN_PRESETS.resident;
      const target = transform.walking ? Math.min(1, 0.4 + Math.max(0, transform.velocity) * 0.5) : 0;
      let swingAmount = this.amplitude[i];
      swingAmount += (target - swingAmount) * smoothed;
      if (target === 0 && swingAmount < 1e-4) swingAmount = 0;
      this.amplitude[i] = swingAmount;

      const poseId = poseForTransform(transform);
      if (this.poseTarget[i] !== poseId) {
        this.poseFrom[i] = { ...this.poseAt[i] };
        this.poseTarget[i] = poseId;
        this.poseBlend[i] = 0;
      }
      if (this.poseBlend[i] < 1) {
        this.poseBlend[i] = Math.min(1, this.poseBlend[i] + blendStep);
      }
      const pose = blendPose(
        this.poseFrom[i],
        PEDESTRIAN_POSES[this.poseTarget[i]] ?? PEDESTRIAN_POSES.idle,
        this.poseBlend[i]
      );
      this.poseAt[i] = pose;

      const phase = transform.animationPhase * timeScale;
      const stride = pose.stride;
      const swing = Math.sin(phase) * swingAmount * stride;
      // Walking bobs twice per stride; standing keeps a slow breathing rise.
      const bob =
        (transform.walking
          ? Math.abs(Math.sin(phase)) * 0.028 * swingAmount * stride
          : Math.sin(seconds * 1.7 + i * 2.1) * 0.006) - pose.drop;

      const height = style.height;
      const girth = height * style.build;
      this.root.compose(
        this.position.set(transform.position.x, transform.position.y + bob, transform.position.z),
        this.quaternion
          .setFromAxisAngle(UP, transform.rotation)
          .multiply(this.tilt.setFromAxisAngle(X_AXIS, pose.lean)),
        this.scale.set(girth, height, girth)
      );

      body.mesh.setMatrixAt(slot, this.root);
      sash.mesh.setMatrixAt(slot, this.root);
      collar.mesh.setMatrixAt(slot, this.root);
      // L1 drops the shoulder pole: it is the one part a silhouette does not need.
      if (style.burden && level === 0) burden.mesh.setMatrixAt(slot, this.root);
      else burden.mesh.setMatrixAt(slot, HIDDEN_MATRIX);

      const headScale = style.head;
      this.local.compose(
        this.position.set(0, PEDESTRIAN_RIG.headY, 0),
        this.quaternion.setFromAxisAngle(X_AXIS, pose.headPitch),
        this.scale.set(headScale, headScale, headScale)
      );
      this.out.multiplyMatrices(this.root, this.local);
      head.mesh.setMatrixAt(slot, this.out);

      const headwearScale = style.headwearScale;
      this.local.compose(
        this.position.set(0, PEDESTRIAN_RIG.headwearY, 0),
        this.quaternion.setFromAxisAngle(X_AXIS, pose.headPitch),
        this.scale.set(
          headScale * headwearScale[0],
          headScale * headwearScale[1],
          headScale * headwearScale[2]
        )
      );
      this.out.multiplyMatrices(this.root, this.local);
      headwear.mesh.setMatrixAt(slot, this.out);

      const legAngle = swing * 0.55 + pose.legFold;
      const armAngle = swing * 0.45;
      for (let side = 0; side < 2; side++) {
        const direction = side === 0 ? -1 : 1;
        const limbSlot = slot * 2 + side;

        this.local.compose(
          this.position.set(direction * PEDESTRIAN_RIG.hipX, PEDESTRIAN_RIG.hipY, 0),
          this.quaternion.setFromAxisAngle(X_AXIS, direction * legAngle),
          ONE
        );
        this.out.multiplyMatrices(this.root, this.local);
        legs.mesh.setMatrixAt(limbSlot, this.out);
        shoes.mesh.setMatrixAt(limbSlot, this.out);

        this.local.compose(
          this.position.set(direction * PEDESTRIAN_RIG.shoulderX, PEDESTRIAN_RIG.shoulderY, 0),
          this.quaternion
            .setFromAxisAngle(X_AXIS, -direction * armAngle - pose.armFold)
            .multiply(this.tilt.setFromAxisAngle(Z_AXIS, direction * pose.armSpread)),
          ONE
        );
        this.out.multiplyMatrices(this.root, this.local);
        arms.mesh.setMatrixAt(limbSlot, this.out);
      }

      // The city's own rain behaviour keeps people under awnings; whoever is still
      // walking in the open gets an umbrella over their head.
      if (this.rainLevel > 0.15 && transform.walking) {
        this.local.compose(
          this.position.set(
            transform.position.x,
            transform.position.y + height * 1.05 + bob,
            transform.position.z
          ),
          this.quaternion.setFromAxisAngle(UP, transform.rotation),
          ONE
        );
        this.umbrella.setMatrixAt(slot, this.local);
      } else {
        this.umbrella.setMatrixAt(slot, HIDDEN_MATRIX);
      }

      slot += 1;
    }

    this.nearCount = slot;
    this.umbrella.count = slot;
    this.umbrella.visible = slot > 0 && this.rainLevel > 0.15;
    this.umbrella.instanceMatrix.needsUpdate = true;
    for (let p = 0; p < this.parts.length; p++) {
      const batch = this.parts[p];
      batch.mesh.count = slot * batch.instancesPerPerson;
      // Nothing near the camera means nine draw calls that would draw nothing.
      batch.mesh.visible = slot > 0;
      batch.mesh.instanceMatrix.needsUpdate = true;
      if (colorsDirty && batch.mesh.instanceColor) batch.mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    if (this.disposeTimer !== null) {
      clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
    for (const batch of this.parts) batch.mesh.dispose();
  }

  private colorize(slot: number, preset: CharacterPreset): void {
    const colors = PEDESTRIAN_COLORS[preset] ?? PEDESTRIAN_COLORS.resident;
    for (const batch of this.parts) {
      const color = colors[batch.colorSlot];
      const base = slot * batch.instancesPerPerson;
      for (let i = 0; i < batch.instancesPerPerson; i++) {
        batch.mesh.setColorAt(base + i, color);
      }
    }
  }
}
