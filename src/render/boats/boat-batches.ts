import * as THREE from "three";
import type { BoatTransform } from "../../simulation/boats/boat-types";
import type { BoatPreset, BoatType } from "../../world/boats/boat-presets";
import { boatPreset } from "../../world/boats/boat-presets";
import {
  BOAT_HIDE_DISTANCE,
  BOAT_MATERIAL,
  BOAT_PALETTES,
  BOAT_PARTS,
  BOAT_PROPORTIONS,
  BOAT_WATERLINE_Y,
  CARGO_SLOTS,
  CREW_SEATS,
  type BoatColorSlot,
  type BoatPartId,
  type BoatPartSpec,
} from "./boat-parts";
import { boatInstanceRegistry } from "./boat-picking";

const PRESET_BY_TYPE: Record<BoatType, BoatPreset> = {
  caochuan: boatPreset("caochuan"),
  freighter: boatPreset("freighter"),
  passenger: boatPreset("passenger"),
  combo: boatPreset("combo"),
  pleasure: boatPreset("pleasure"),
  fishing: boatPreset("fishing"),
};

const UNIT_SCALE = new THREE.Vector3(1, 1, 1);
/** Parked far below the town instead of scaling to zero, which keeps normals sane. */
const HIDDEN_MATRIX = new THREE.Matrix4().makeTranslation(0, -1000, 0);
const MAX_STEP_SECONDS = 0.1;

/**
 * Renderer-side oar clock. The simulation owns boat positions; this clock only
 * makes the stroke advance at wall-clock speed regardless of brush pauses.
 */
export class BoatAnimationClock {
  private elapsedSeconds = 0;

  advance(deltaSeconds: number): number {
    const step = Math.min(Math.max(deltaSeconds, 0), MAX_STEP_SECONDS);
    this.elapsedSeconds += step;
    return this.elapsedSeconds;
  }
}

export const boatAnimationClock = new BoatAnimationClock();

export interface BoatPartBatch {
  id: BoatPartId;
  mesh: THREE.InstancedMesh;
  instancesPerBoat: number;
  colorSlot: BoatColorSlot;
}

/**
 * Owns the seven instanced part meshes and writes every boat's matrices once
 * per frame. Uses only preallocated Matrix4 / Quaternion / Euler / Vector3, so
 * the frame loop never allocates.
 */
export class BoatBatches {
  readonly capacity: number;
  readonly parts: readonly BoatPartBatch[];

  private readonly typeAt: (BoatType | null)[];
  private readonly root = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly out = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private retainCount = 0;
  private disposeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(capacity: number) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.typeAt = new Array<BoatType | null>(this.capacity).fill(null);
    this.parts = BOAT_PARTS.map((spec: BoatPartSpec) => {
      const mesh = new THREE.InstancedMesh(spec.geometry, BOAT_MATERIAL, this.capacity * spec.instancesPerBoat);
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Instances move every frame; the base geometry bounds mean nothing.
      mesh.frustumCulled = false;
      // Boats move every frame, so casting would force a shadow refresh per move.
      // They are excluded on purpose (lesson 6): the frozen map stays valid.
      mesh.castShadow = false;
      mesh.receiveShadow = spec.id === "hull" || spec.id === "cabin" || spec.id === "cargo";
      mesh.name = "boat-" + spec.id;
      return {
        id: spec.id,
        mesh,
        instancesPerBoat: spec.instancesPerBoat,
        colorSlot: spec.colorSlot,
      };
    });

    // Seed every instance colour so the buffers exist before the first type
    // change; the first update overwrites them with the real preset colours.
    for (let i = 0; i < this.capacity; i++) this.colorize(i, "caochuan");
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

  update(
    transforms: readonly BoatTransform[],
    cameraPosition: THREE.Vector3,
    seconds: number,
    _deltaSeconds: number
  ): void {
    const count = Math.min(transforms.length, this.capacity);
    boatInstanceRegistry.sync(transforms);

    for (let p = 0; p < this.parts.length; p++) {
      const batch = this.parts[p];
      batch.mesh.count = count * batch.instancesPerBoat;
    }
    if (count === 0) return;

    // Order mirrors BOAT_PARTS in boat-parts.ts. Index reads, not destructuring:
    // array destructuring would allocate an iterator on every frame.
    const hull = this.parts[0];
    const cabin = this.parts[1];
    const mast = this.parts[2];
    const flag = this.parts[3];
    const oars = this.parts[4];
    const crew = this.parts[5];
    const cargo = this.parts[6];
    const time = seconds;
    const hideSq = BOAT_HIDE_DISTANCE * BOAT_HIDE_DISTANCE;
    const camX = cameraPosition.x;
    const camY = cameraPosition.y;
    const camZ = cameraPosition.z;
    let colorsDirty = false;

    for (let i = 0; i < count; i++) {
      const transform = transforms[i];
      const preset = PRESET_BY_TYPE[transform.type];
      const proportions = BOAT_PROPORTIONS[transform.type];

      if (this.typeAt[i] !== transform.type) {
        this.colorize(i, transform.type);
        this.typeAt[i] = transform.type;
        colorsDirty = true;
      }

      const distanceSq =
        (transform.position.x - camX) ** 2 +
        (transform.position.y - camY) ** 2 +
        (transform.position.z - camZ) ** 2;
      if (distanceSq > hideSq) {
        this.hideBoat(i);
        continue;
      }

      const phase = i * 1.7;
      const speed = Math.max(0, transform.speed);
      const heave = Math.sin(time * 1.3 + phase) * 0.022;
      const roll = Math.sin(time * 0.85 + phase * 1.9) * 0.014;
      const pitch = Math.sin(time * 1.05 + phase * 1.3) * 0.006;

      this.root.compose(
        this.position.set(
          transform.position.x,
          transform.position.y + BOAT_WATERLINE_Y + heave,
          transform.position.z
        ),
        this.quaternion.setFromEuler(this.euler.set(pitch, transform.heading, roll, "YXZ")),
        UNIT_SCALE
      );

      const length = preset.length;
      const beam = preset.width;
      const deckY = preset.draft * 0.24;

      this.local.makeScale(beam, preset.draft, length);
      this.out.multiplyMatrices(this.root, this.local);
      hull.mesh.setMatrixAt(i, this.out);

      this.local.makeScale(
        beam * proportions.cabinBeam,
        length * proportions.cabinHeight,
        length * proportions.cabinLength
      );
      this.local.setPosition(0, deckY, length * proportions.cabinZ);
      this.out.multiplyMatrices(this.root, this.local);
      cabin.mesh.setMatrixAt(i, this.out);

      // Mast lowering is a vertical scale: top height = mastHeight * extension.
      const mastTop = preset.mastHeight * transform.mast.extension;
      const mastSpan = Math.max(0.06, mastTop - deckY);
      this.local.makeScale(proportions.mastThickness, mastSpan, proportions.mastThickness);
      this.local.setPosition(0, deckY, length * proportions.mastZ);
      this.out.multiplyMatrices(this.root, this.local);
      mast.mesh.setMatrixAt(i, this.out);

      const flagScale = length * proportions.flagScale;
      this.local.makeScale(flagScale, flagScale, flagScale);
      this.local.setPosition(0, Math.max(deckY, mastTop - 0.04), length * proportions.mastZ);
      this.out.multiplyMatrices(this.root, this.local);
      flag.mesh.setMatrixAt(i, this.out);

      const stroke = Math.sin(time * (1.1 + speed * 1.4) + phase) * 0.3;
      const oarLength = length * proportions.oarLength;
      const oarBase = i * oars.instancesPerBoat;
      for (let slot = 0; slot < oars.instancesPerBoat; slot++) {
        if (slot >= preset.oars) {
          oars.mesh.setMatrixAt(oarBase + slot, HIDDEN_MATRIX);
          continue;
        }
        const side = slot % 2 === 0 ? -1 : 1;
        const station = slot < 2 ? 0.12 : -0.06;
        this.euler.set(0, side < 0 ? Math.PI - stroke : stroke, 0);
        this.local.compose(
          this.position.set(side * beam * 0.47, deckY - 0.02, length * station),
          this.quaternion.setFromEuler(this.euler),
          this.scale.set(oarLength, 1, 1)
        );
        this.out.multiplyMatrices(this.root, this.local);
        oars.mesh.setMatrixAt(oarBase + slot, this.out);
      }

      const crewCount = Math.min(crew.instancesPerBoat, Math.max(0, Math.round(transform.crew)));
      const crewBase = i * crew.instancesPerBoat;
      for (let slot = 0; slot < crew.instancesPerBoat; slot++) {
        if (slot >= crewCount) {
          crew.mesh.setMatrixAt(crewBase + slot, HIDDEN_MATRIX);
          continue;
        }
        const seat = CREW_SEATS[slot];
        const crewScale = 1.5 + ((i * 7 + slot * 3) % 5) * 0.025;
        this.local.makeScale(crewScale, crewScale, crewScale);
        this.local.setPosition(beam * seat.x, deckY, length * seat.z);
        this.out.multiplyMatrices(this.root, this.local);
        crew.mesh.setMatrixAt(crewBase + slot, this.out);
      }

      const capacity = Math.max(1, transform.capacity);
      const loaded = Math.min(1, Math.max(0, transform.cargo / capacity));
      const cargoCount =
        loaded <= 0
          ? 0
          : Math.min(cargo.instancesPerBoat, Math.max(1, Math.round(loaded * cargo.instancesPerBoat)));
      const boxWidth = beam * 0.2;
      const boxHeight = Math.min(0.6, Math.max(0.34, length * 0.03));
      const boxDepth = length * 0.045;
      const cargoZ = Math.max(
        0.1,
        proportions.cabinZ + proportions.cabinLength * 0.5 + 0.1
      );
      const cargoBase = i * cargo.instancesPerBoat;
      for (let slot = 0; slot < cargo.instancesPerBoat; slot++) {
        if (slot >= cargoCount) {
          cargo.mesh.setMatrixAt(cargoBase + slot, HIDDEN_MATRIX);
          continue;
        }
        const spot = CARGO_SLOTS[slot];
        this.local.makeScale(boxWidth, boxHeight, boxDepth);
        this.local.setPosition(
          beam * spot.x,
          deckY + spot.layer * (boxHeight + 0.02),
          length * (cargoZ + spot.z)
        );
        this.out.multiplyMatrices(this.root, this.local);
        cargo.mesh.setMatrixAt(cargoBase + slot, this.out);
      }
    }

    for (let p = 0; p < this.parts.length; p++) {
      const batch = this.parts[p];
      batch.mesh.instanceMatrix.needsUpdate = true;
      if (colorsDirty && batch.mesh.instanceColor) batch.mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    if (this.disposeTimer !== null) {
      clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
    boatInstanceRegistry.clear();
    for (const batch of this.parts) batch.mesh.dispose();
  }

  private hideBoat(boatIndex: number): void {
    for (let p = 0; p < this.parts.length; p++) {
      const batch = this.parts[p];
      const base = boatIndex * batch.instancesPerBoat;
      for (let slot = 0; slot < batch.instancesPerBoat; slot++) {
        batch.mesh.setMatrixAt(base + slot, HIDDEN_MATRIX);
      }
    }
  }

  private colorize(boatIndex: number, type: BoatType): void {
    const palette = BOAT_PALETTES[type];
    for (const batch of this.parts) {
      const colour = palette[batch.colorSlot];
      const base = boatIndex * batch.instancesPerBoat;
      for (let slot = 0; slot < batch.instancesPerBoat; slot++) {
        batch.mesh.setColorAt(base + slot, colour);
      }
    }
  }
}
