import * as THREE from "three";
import type { VehicleTransform } from "../../simulation/vehicles/vehicle-types";
import type { VehiclePartId } from "./vehicle-models";
import {
  ANIMAL_COLORS,
  ANIMAL_HIPS,
  ANIMAL_LEG_COLORS,
  CABIN_BASE_Y,
  CANON_BED_LENGTH,
  CANON_BED_WIDTH,
  CARGO_COLOR,
  CREW_ROBE_COLORS,
  CREW_SKIN_COLOR,
  DECK_THICKNESS,
  VEHICLE_HIDE_DISTANCE,
  VEHICLE_MODELS,
  VEHICLE_PALETTES,
  VEHICLE_PART_SPECS,
  WHEEL_COLOR,
} from "./vehicle-models";

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const UNIT_SCALE = new THREE.Vector3(1, 1, 1);
const IDENTITY_QUATERNION = new THREE.Quaternion();
const HIDDEN_MATRIX = new THREE.Matrix4().makeTranslation(0, -1000, 0);
const PICK_SPHERE = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4000);
const GAIT_SWING = 0.42;
const CREW_BOB = 0.02;
const MAX_STEP_SECONDS = 0.1;

export interface VehiclePartBatch {
  id: VehiclePartId;
  mesh: THREE.InstancedMesh;
  instancesPerVehicle: number;
  slots: Int32Array;
}

const EMPTY_IDS: readonly string[] = [];

class VehicleIdRegistry {
  private ids: readonly string[] = EMPTY_IDS;

  sync(transforms: readonly VehicleTransform[]): void {
    const ids = this.ids;
    let changed = ids.length !== transforms.length;
    if (!changed) {
      for (let index = 0; index < transforms.length; index += 1) {
        if (ids[index] !== transforms[index].vehicleId) {
          changed = true;
          break;
        }
      }
    }
    if (changed) this.ids = transforms.map((transform) => transform.vehicleId);
  }

  at(index: number): string | undefined {
    return index >= 0 && index < this.ids.length ? this.ids[index] : undefined;
  }
}

export class VehicleBatches {
  readonly capacity: number;
  readonly parts: readonly VehiclePartBatch[];

  private readonly bed: VehiclePartBatch;
  private readonly canopy: VehiclePartBatch;
  private readonly cabin: VehiclePartBatch;
  private readonly wheel: VehiclePartBatch;
  private readonly shaft: VehiclePartBatch;
  private readonly animal: VehiclePartBatch;
  private readonly animalLeg: VehiclePartBatch;
  private readonly pack: VehiclePartBatch;
  private readonly crew: VehiclePartBatch;
  private readonly crewHead: VehiclePartBatch;
  private readonly cargo: VehiclePartBatch;

  private readonly ids = new VehicleIdRegistry();
  private readonly gait: Float32Array;
  private readonly root = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly limb = new THREE.Matrix4();
  private readonly out = new THREE.Matrix4();
  private readonly limbOut = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly tilt = new THREE.Quaternion();
  private selectedId: string | null = null;
  private retainCount = 0;
  private disposeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(capacity: number) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.gait = new Float32Array(this.capacity);
    const bed = this.createPart("bed");
    const canopy = this.createPart("canopy");
    const cabin = this.createPart("cabin");
    const wheel = this.createPart("wheel");
    const shaft = this.createPart("shaft");
    const animal = this.createPart("animal");
    const animalLeg = this.createPart("animalLeg");
    const pack = this.createPart("pack");
    const crew = this.createPart("crew");
    const crewHead = this.createPart("crewHead");
    const cargo = this.createPart("cargo");
    this.bed = bed;
    this.canopy = canopy;
    this.cabin = cabin;
    this.wheel = wheel;
    this.shaft = shaft;
    this.animal = animal;
    this.animalLeg = animalLeg;
    this.pack = pack;
    this.crew = crew;
    this.crewHead = crewHead;
    this.cargo = cargo;
    this.parts = [
      bed,
      canopy,
      cabin,
      wheel,
      shaft,
      animal,
      animalLeg,
      pack,
      crew,
      crewHead,
      cargo,
    ];
  }

  setSelected(vehicleId: string | null): void {
    this.selectedId = vehicleId;
  }

  vehicleIdAt(partIndex: number, instanceId: number): string | null {
    if (partIndex < 0 || partIndex >= this.parts.length) return null;
    const part = this.parts[partIndex];
    if (instanceId < 0 || instanceId >= part.slots.length) return null;
    const owner = part.slots[instanceId];
    return owner < 0 ? null : this.ids.at(owner) ?? null;
  }

  update(
    transforms: readonly VehicleTransform[],
    cameraPosition: THREE.Vector3,
    deltaSeconds: number
  ): void {
    const count = Math.min(transforms.length, this.capacity);
    this.ids.sync(transforms);

    const camX = cameraPosition.x;
    const camY = cameraPosition.y;
    const camZ = cameraPosition.z;
    const hideSq = VEHICLE_HIDE_DISTANCE * VEHICLE_HIDE_DISTANCE;
    const step = Math.min(Math.max(deltaSeconds, 0), MAX_STEP_SECONDS);
    const gaitBlend = 1 - Math.exp(-step * 9);
    const selectedId = this.selectedId;

    let bedSlot = 0;
    let canopySlot = 0;
    let cabinSlot = 0;
    let wheelSlot = 0;
    let shaftSlot = 0;
    let animalSlot = 0;
    let legSlot = 0;
    let packSlot = 0;
    let crewSlot = 0;
    let headSlot = 0;
    let cargoSlot = 0;

    for (let index = 0; index < count; index += 1) {
      const transform = transforms[index];
      const model = VEHICLE_MODELS[transform.type];
      const palette = VEHICLE_PALETTES[transform.type];
      const selected = selectedId !== null && this.ids.at(index) === selectedId;

      const dx = transform.position.x - camX;
      const dy = transform.position.y - camY;
      const dz = transform.position.z - camZ;
      const visible = dx * dx + dy * dy + dz * dz <= hideSq;

      if (visible) {
        this.root.compose(
          this.position.set(transform.position.x, transform.position.y, transform.position.z),
          this.quaternion.setFromAxisAngle(UP, transform.rotation),
          UNIT_SCALE
        );
      }

      const target = Math.min(1, Math.abs(transform.speed) * 2.5);
      const previous = this.gait[index];
      const amble = previous + (target - previous) * gaitBlend;
      this.gait[index] = amble;
      const woodColor = selected ? palette.highlight : palette.wood;

      if (model.bedLength > 0) {
        this.local.compose(
          this.position.set(0, model.deckY, 0),
          IDENTITY_QUATERNION,
          this.scale.set(model.bedWidth / CANON_BED_WIDTH, 1, model.bedLength / CANON_BED_LENGTH)
        );
        this.out.multiplyMatrices(this.root, this.local);
        this.write(this.bed, bedSlot, visible ? this.out : HIDDEN_MATRIX, index, woodColor);
        bedSlot += 1;
      }

      if (model.canopyArch > 0) {
        this.local.compose(
          this.position.set(0, model.deckY + DECK_THICKNESS, 0),
          IDENTITY_QUATERNION,
          this.scale.set(model.bedWidth / 2 - 0.06, model.canopyArch, model.bedLength * 0.44)
        );
        this.out.multiplyMatrices(this.root, this.local);
        this.write(
          this.canopy,
          canopySlot,
          visible ? this.out : HIDDEN_MATRIX,
          index,
          selected ? palette.highlight : palette.accent
        );
        canopySlot += 1;
      }

      if (model.hasCabin) {
        this.local.compose(
          this.position.set(0, CABIN_BASE_Y, 0),
          IDENTITY_QUATERNION,
          UNIT_SCALE
        );
        this.out.multiplyMatrices(this.root, this.local);
        this.write(this.cabin, cabinSlot, visible ? this.out : HIDDEN_MATRIX, index, woodColor);
        cabinSlot += 1;
      }

      for (let wheelIndex = 0; wheelIndex < model.wheels; wheelIndex += 1) {
        const wheelX = model.wheels === 1 ? 0 : wheelIndex === 0 ? -model.wheelX : model.wheelX;
        this.local.compose(
          this.position.set(wheelX, model.wheelRadius, model.wheelZ),
          this.quaternion.setFromAxisAngle(X_AXIS, transform.wheelAngle),
          this.scale.set(model.wheelRadius, model.wheelRadius, model.wheelRadius)
        );
        this.out.multiplyMatrices(this.root, this.local);
        this.write(this.wheel, wheelSlot, visible ? this.out : HIDDEN_MATRIX, index, WHEEL_COLOR);
        wheelSlot += 1;
      }

      for (let shaftIndex = 0; shaftIndex < model.shafts.length; shaftIndex += 1) {
        const shaft = model.shafts[shaftIndex];
        this.local.compose(
          this.position.set(shaft.x, shaft.y, shaft.z),
          this.quaternion
            .setFromAxisAngle(UP, shaft.yaw)
            .multiply(this.tilt.setFromAxisAngle(X_AXIS, shaft.tilt)),
          this.scale.set(1, 1, shaft.length)
        );
        this.out.multiplyMatrices(this.root, this.local);
        this.write(this.shaft, shaftSlot, visible ? this.out : HIDDEN_MATRIX, index, woodColor);
        shaftSlot += 1;
      }

      const animalKind = model.animalKind;
      if (animalKind !== null) {
        const animalColor = ANIMAL_COLORS[animalKind];
        const legColor = ANIMAL_LEG_COLORS[animalKind];
        const animalCount = Math.min(model.animals.length, Math.max(0, transform.animals));
        for (let animalIndex = 0; animalIndex < animalCount; animalIndex += 1) {
          const spot = model.animals[animalIndex];
          this.local.compose(
            this.position.set(spot.x, 0, spot.z),
            this.quaternion.setFromAxisAngle(UP, spot.yaw),
            this.scale.set(spot.scale, spot.scale, spot.scale)
          );
          this.out.multiplyMatrices(this.root, this.local);
          this.write(
            this.animal,
            animalSlot,
            visible ? this.out : HIDDEN_MATRIX,
            index,
            animalColor
          );
          animalSlot += 1;

          if (model.hasPack) {
            this.write(
              this.pack,
              packSlot,
              visible ? this.out : HIDDEN_MATRIX,
              index,
              palette.accent
            );
            packSlot += 1;
          }

          for (let legIndex = 0; legIndex < ANIMAL_HIPS.length; legIndex += 1) {
            const hip = ANIMAL_HIPS[legIndex];
            const diagonal = legIndex === 0 || legIndex === 3 ? 0 : Math.PI;
            const swing = Math.sin(transform.wheelAngle * 1.15 + diagonal) * GAIT_SWING * amble;
            this.limb.compose(
              this.position.set(hip.x, hip.y, hip.z),
              this.quaternion.setFromAxisAngle(X_AXIS, swing),
              UNIT_SCALE
            );
            this.limbOut.multiplyMatrices(this.out, this.limb);
            this.write(
              this.animalLeg,
              legSlot,
              visible ? this.limbOut : HIDDEN_MATRIX,
              index,
              legColor
            );
            legSlot += 1;
          }
        }
      }

      const crewCount = Math.min(model.crew.length, Math.max(0, transform.crew));
      for (let crewIndex = 0; crewIndex < crewCount; crewIndex += 1) {
        const spot = model.crew[crewIndex];
        const bob = Math.sin(transform.wheelAngle * 2.4 + crewIndex * 2.1) * CREW_BOB * amble;
        this.local.compose(
          this.position.set(spot.x, bob, spot.z),
          this.quaternion.setFromAxisAngle(UP, spot.yaw),
          this.scale.set(spot.scale, spot.scale, spot.scale)
        );
        this.out.multiplyMatrices(this.root, this.local);
        const matrix = visible ? this.out : HIDDEN_MATRIX;
        this.write(
          this.crew,
          crewSlot,
          matrix,
          index,
          CREW_ROBE_COLORS[crewIndex % CREW_ROBE_COLORS.length]
        );
        this.write(this.crewHead, headSlot, matrix, index, CREW_SKIN_COLOR);
        crewSlot += 1;
        headSlot += 1;
      }

      const capacity = transform.capacity;
      for (let cargoIndex = 0; cargoIndex < model.cargo.length; cargoIndex += 1) {
        const spot = model.cargo[cargoIndex];
        const carried =
          capacity > 0 && transform.load * model.cargo.length > cargoIndex * capacity;
        this.local.compose(
          this.position.set(spot.x, spot.y, spot.z),
          IDENTITY_QUATERNION,
          this.scale.set(spot.scale, spot.scale, spot.scale)
        );
        this.out.multiplyMatrices(this.root, this.local);
        this.write(
          this.cargo,
          cargoSlot,
          visible && carried ? this.out : HIDDEN_MATRIX,
          index,
          CARGO_COLOR
        );
        cargoSlot += 1;
      }
    }

    this.bed.mesh.count = bedSlot;
    this.canopy.mesh.count = canopySlot;
    this.cabin.mesh.count = cabinSlot;
    this.wheel.mesh.count = wheelSlot;
    this.shaft.mesh.count = shaftSlot;
    this.animal.mesh.count = animalSlot;
    this.animalLeg.mesh.count = legSlot;
    this.pack.mesh.count = packSlot;
    this.crew.mesh.count = crewSlot;
    this.crewHead.mesh.count = headSlot;
    this.cargo.mesh.count = cargoSlot;

    for (const part of this.parts) {
      part.mesh.instanceMatrix.needsUpdate = true;
      if (part.mesh.instanceColor !== null) part.mesh.instanceColor.needsUpdate = true;
    }
  }

  retain(): void {
    this.retainCount += 1;
    if (this.disposeTimer !== null) {
      clearTimeout(this.disposeTimer);
      this.disposeTimer = null;
    }
  }

  release(): void {
    this.retainCount = Math.max(0, this.retainCount - 1);
    if (this.retainCount > 0) return;
    this.disposeTimer = setTimeout(() => {
      this.disposeTimer = null;
      if (this.retainCount === 0) this.dispose();
    }, 0);
  }

  dispose(): void {
    for (const part of this.parts) part.mesh.dispose();
  }

  private createPart(id: VehiclePartId): VehiclePartBatch {
    const spec = VEHICLE_PART_SPECS[id];
    const count = this.capacity * spec.instancesPerVehicle;
    const mesh = new THREE.InstancedMesh(spec.geometry, spec.material, count);
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.boundingSphere = PICK_SPHERE.clone();
    mesh.name = "vehicle-" + id;
    return {
      id,
      mesh,
      instancesPerVehicle: spec.instancesPerVehicle,
      slots: new Int32Array(count).fill(-1),
    };
  }

  private write(
    batch: VehiclePartBatch,
    slot: number,
    matrix: THREE.Matrix4,
    owner: number,
    color: THREE.Color
  ): void {
    batch.mesh.setMatrixAt(slot, matrix);
    batch.mesh.setColorAt(slot, color);
    batch.slots[slot] = owner;
  }
}
