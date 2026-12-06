import * as THREE from "three";
import type { VehicleType } from "../../world/transport/transport-types";
import { vehiclePreset } from "../../world/vehicles/vehicle-presets";
import { GeoBatch } from "../shared/geo-batch";

export type VehiclePartId =
  | "bed"
  | "canopy"
  | "cabin"
  | "wheel"
  | "shaft"
  | "animal"
  | "animalLeg"
  | "pack"
  | "crew"
  | "crewHead"
  | "cargo";

export type AnimalKind = "mule" | "horse" | "ox" | "camel";

export interface VehiclePartSpec {
  id: VehiclePartId;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  instancesPerVehicle: number;
}

export interface SpotPlacement {
  x: number;
  z: number;
  yaw: number;
  scale: number;
}

export interface ShaftPlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  tilt: number;
  length: number;
}

export interface CargoPlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export interface VehicleModel {
  type: VehicleType;
  bedWidth: number;
  bedLength: number;
  deckY: number;
  canopyArch: number;
  hasCabin: boolean;
  hasPack: boolean;
  wheels: number;
  wheelRadius: number;
  wheelX: number;
  wheelZ: number;
  animalKind: AnimalKind | null;
  animalScale: number;
  animals: readonly SpotPlacement[];
  shafts: readonly ShaftPlacement[];
  crew: readonly SpotPlacement[];
  cargo: readonly CargoPlacement[];
}

export interface VehiclePalette {
  wood: THREE.Color;
  accent: THREE.Color;
  highlight: THREE.Color;
}

const IDENTITY = new THREE.Matrix4();
const WHITE = new THREE.Color("#ffffff");

export const CANON_BED_WIDTH = 1.9;
export const CANON_BED_LENGTH = 2.6;
export const DECK_THICKNESS = 0.1;
export const CABIN_WIDTH = 1.05;
export const CABIN_LENGTH = 1.05;
export const CABIN_BODY_HEIGHT = 0.85;
export const CABIN_BASE_Y = 1.42;
export const SEDAN_POLE_Y = 1.36;
export const SEDAN_POLE_LENGTH = 2.4;
export const VEHICLE_HIDE_DISTANCE = 400;
export const CANON_ANIMAL_HEIGHT = 1.6;

export const ANIMAL_HIPS: readonly { x: number; y: number; z: number }[] = [
  { x: -0.2, y: 0.82, z: 0.5 },
  { x: 0.2, y: 0.82, z: 0.5 },
  { x: -0.2, y: 0.82, z: -0.5 },
  { x: 0.2, y: 0.82, z: -0.5 },
];

export const VEHICLE_WOOD_MATERIAL = new THREE.MeshStandardMaterial({
  color: "#ffffff",
  roughness: 0.84,
  metalness: 0,
});

export const VEHICLE_CLOTH_MATERIAL = new THREE.MeshStandardMaterial({
  color: "#ffffff",
  roughness: 0.96,
  metalness: 0,
  side: THREE.DoubleSide,
});

export const VEHICLE_MATTE_MATERIAL = new THREE.MeshStandardMaterial({
  color: "#ffffff",
  roughness: 0.92,
  metalness: 0,
});

export const WHEEL_COLOR = new THREE.Color("#5b4025");
export const CARGO_COLOR = new THREE.Color("#b3a179");
export const CREW_SKIN_COLOR = new THREE.Color("#c1926a");
export const CREW_ROBE_COLORS: readonly THREE.Color[] = [
  new THREE.Color("#b7a98d"),
  new THREE.Color("#66707a"),
];

export const ANIMAL_COLORS: Record<AnimalKind, THREE.Color> = {
  mule: new THREE.Color("#6b5b49"),
  horse: new THREE.Color("#4b3a2c"),
  ox: new THREE.Color("#6f5a45"),
  camel: new THREE.Color("#a58a63"),
};

export const ANIMAL_LEG_COLORS: Record<AnimalKind, THREE.Color> = {
  mule: new THREE.Color("#584a3b"),
  horse: new THREE.Color("#3d2f24"),
  ox: new THREE.Color("#5a4838"),
  camel: new THREE.Color("#86704f"),
};

function finishBatch(batch: GeoBatch): THREE.BufferGeometry {
  const geometry = batch.build();
  if (geometry === null) throw new Error("empty vehicle geometry batch");
  return geometry;
}

function mergeShapes(shapes: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const batch = new GeoBatch();
  for (const shape of shapes) {
    batch.add(shape, IDENTITY);
    shape.dispose();
  }
  return finishBatch(batch);
}

function buildBedGeometry(): THREE.BufferGeometry {
  const batch = new GeoBatch();
  const halfWidth = CANON_BED_WIDTH / 2;
  const halfLength = CANON_BED_LENGTH / 2;
  batch.box([CANON_BED_WIDTH, DECK_THICKNESS, CANON_BED_LENGTH], [0, DECK_THICKNESS / 2, 0]);
  for (const side of [-1, 1]) {
    batch.box(
      [0.08, 0.32, CANON_BED_LENGTH - 0.12],
      [side * (halfWidth - 0.06), DECK_THICKNESS + 0.16, 0]
    );
  }
  for (const end of [-1, 1]) {
    batch.box(
      [CANON_BED_WIDTH - 0.16, 0.28, 0.07],
      [0, DECK_THICKNESS + 0.14, end * (halfLength - 0.05)]
    );
  }
  for (const axle of [-0.52, 0.46]) {
    batch.box([CANON_BED_WIDTH + 0.04, 0.09, 0.11], [0, -0.04, axle]);
  }
  batch.box(
    [CANON_BED_WIDTH - 0.2, 0.05, CANON_BED_LENGTH - 0.5],
    [0, DECK_THICKNESS + 0.02, 0]
  );
  return finishBatch(batch);
}

function buildCanopyGeometry(): THREE.BufferGeometry {
  const shell = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true, Math.PI / 2, Math.PI);
  shell.rotateX(Math.PI / 2);
  const front = new THREE.CircleGeometry(1, 12, 0, Math.PI);
  front.translate(0, 0, 0.5);
  const back = new THREE.CircleGeometry(1, 12, 0, Math.PI);
  back.rotateY(Math.PI);
  back.translate(0, 0, -0.5);
  return mergeShapes([shell, front, back]);
}

function buildCabinGeometry(): THREE.BufferGeometry {
  const batch = new GeoBatch();
  batch.box([CABIN_WIDTH, CABIN_BODY_HEIGHT, CABIN_LENGTH], [0, CABIN_BODY_HEIGHT / 2, 0]);
  batch.box([CABIN_WIDTH + 0.1, 0.07, CABIN_LENGTH + 0.1], [0, 0.03, 0]);
  batch.box([CABIN_WIDTH + 0.06, 0.06, CABIN_LENGTH + 0.06], [0, 0.62, 0]);
  batch.box(
    [CABIN_WIDTH + 0.12, 0.05, CABIN_LENGTH + 0.12],
    [0, CABIN_BODY_HEIGHT, 0]
  );
  const roof = new THREE.ConeGeometry(CABIN_WIDTH * 0.78, 0.3, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, CABIN_BODY_HEIGHT + 0.15, 0);
  batch.add(roof, IDENTITY);
  roof.dispose();
  return finishBatch(batch);
}

function buildWheelGeometry(): THREE.BufferGeometry {
  const batch = new GeoBatch();
  const felloe = new THREE.TorusGeometry(0.9, 0.075, 5, 14);
  felloe.rotateY(Math.PI / 2);
  batch.add(felloe, IDENTITY);
  felloe.dispose();
  const hub = new THREE.CylinderGeometry(0.13, 0.13, 0.2, 8);
  hub.rotateZ(Math.PI / 2);
  batch.add(hub, IDENTITY);
  hub.dispose();
  for (let spokeIndex = 0; spokeIndex < 8; spokeIndex += 1) {
    const spoke = new THREE.BoxGeometry(0.05, 0.9, 0.045);
    spoke.translate(0, 0.45, 0);
    spoke.rotateX((spokeIndex / 8) * Math.PI * 2);
    batch.add(spoke, IDENTITY);
    spoke.dispose();
  }
  return finishBatch(batch);
}

function buildShaftGeometry(): THREE.BufferGeometry {
  const batch = new GeoBatch();
  batch.box([0.06, 0.06, 1], [0, 0.03, 0.5]);
  batch.box([0.1, 0.1, 0.1], [0, 0.04, 0.94]);
  return finishBatch(batch);
}

function buildAnimalGeometry(): THREE.BufferGeometry {
  const batch = new GeoBatch();
  const torso = new THREE.CapsuleGeometry(0.33, 0.85, 4, 10);
  torso.rotateX(Math.PI / 2);
  torso.scale(1.05, 0.95, 1);
  torso.translate(0, 1, 0);
  batch.add(torso, IDENTITY);
  torso.dispose();

  const hump = new THREE.SphereGeometry(0.24, 8, 6);
  hump.scale(0.9, 0.6, 1.1);
  hump.translate(0, 1.28, -0.02);
  batch.add(hump, IDENTITY);
  hump.dispose();

  const neck = new THREE.CapsuleGeometry(0.14, 0.42, 3, 8);
  neck.rotateX(0.9);
  neck.translate(0, 1.2, 0.55);
  batch.add(neck, IDENTITY);
  neck.dispose();

  const head = new THREE.BoxGeometry(0.22, 0.24, 0.46);
  head.rotateX(0.32);
  head.translate(0, 1.38, 0.86);
  batch.add(head, IDENTITY);
  head.dispose();

  for (const side of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.05, 0.14, 4);
    ear.translate(side * 0.07, 1.5, 0.78);
    batch.add(ear, IDENTITY);
    ear.dispose();
  }

  const tail = new THREE.CapsuleGeometry(0.045, 0.4, 3, 6);
  tail.rotateX(-0.55);
  tail.translate(0, 1, -0.78);
  batch.add(tail, IDENTITY);
  tail.dispose();

  return finishBatch(batch);
}

function buildAnimalLegGeometry(): THREE.BufferGeometry {
  const leg = new THREE.CapsuleGeometry(0.075, 0.67, 3, 6);
  leg.translate(0, -0.41, 0);
  return leg;
}

function buildPackGeometry(): THREE.BufferGeometry {
  const batch = new GeoBatch();
  batch.box([0.62, 0.07, 0.62], [0, 1.3, -0.02]);
  for (const side of [-1, 1]) {
    batch.box([0.2, 0.36, 0.44], [side * 0.42, 1.1, -0.02]);
    batch.box([0.04, 0.34, 0.04], [side * 0.3, 1.14, 0.16]);
  }
  batch.box([0.5, 0.06, 0.5], [0, 1.36, -0.3]);
  return finishBatch(batch);
}

function buildCrewGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.24, 0.02),
    new THREE.Vector2(0.27, 0.16),
    new THREE.Vector2(0.25, 0.6),
    new THREE.Vector2(0.23, 0.98),
    new THREE.Vector2(0.2, 1.2),
    new THREE.Vector2(0.12, 1.32),
  ];
  const robe = new THREE.LatheGeometry(profile, 8);
  robe.scale(1, 1, 0.72);
  const batch = new GeoBatch();
  batch.add(robe, IDENTITY);
  robe.dispose();
  batch.box([0.38, 0.09, 0.18], [0, 1.19, 0.05]);
  return finishBatch(batch);
}

function buildCrewHeadGeometry(): THREE.BufferGeometry {
  const head = new THREE.SphereGeometry(0.115, 8, 6);
  head.scale(1, 1.12, 0.95);
  head.translate(0, 1.46, 0);
  return head;
}

function buildCargoGeometry(): THREE.BufferGeometry {
  const batch = new GeoBatch();
  batch.box([0.5, 0.3, 0.44], [0, 0.15, 0]);
  batch.box([0.54, 0.06, 0.48], [0, 0.33, 0]);
  batch.box([0.56, 0.03, 0.03], [0, 0.2, 0]);
  batch.box([0.03, 0.03, 0.5], [0, 0.2, 0]);
  return finishBatch(batch);
}

export const VEHICLE_PART_SPECS: Record<VehiclePartId, VehiclePartSpec> = {
  bed: {
    id: "bed",
    geometry: buildBedGeometry(),
    material: VEHICLE_WOOD_MATERIAL,
    instancesPerVehicle: 1,
  },
  canopy: {
    id: "canopy",
    geometry: buildCanopyGeometry(),
    material: VEHICLE_CLOTH_MATERIAL,
    instancesPerVehicle: 1,
  },
  cabin: {
    id: "cabin",
    geometry: buildCabinGeometry(),
    material: VEHICLE_WOOD_MATERIAL,
    instancesPerVehicle: 1,
  },
  wheel: {
    id: "wheel",
    geometry: buildWheelGeometry(),
    material: VEHICLE_WOOD_MATERIAL,
    instancesPerVehicle: 2,
  },
  shaft: {
    id: "shaft",
    geometry: buildShaftGeometry(),
    material: VEHICLE_WOOD_MATERIAL,
    instancesPerVehicle: 2,
  },
  animal: {
    id: "animal",
    geometry: buildAnimalGeometry(),
    material: VEHICLE_MATTE_MATERIAL,
    instancesPerVehicle: 2,
  },
  animalLeg: {
    id: "animalLeg",
    geometry: buildAnimalLegGeometry(),
    material: VEHICLE_MATTE_MATERIAL,
    instancesPerVehicle: 8,
  },
  pack: {
    id: "pack",
    geometry: buildPackGeometry(),
    material: VEHICLE_CLOTH_MATERIAL,
    instancesPerVehicle: 2,
  },
  crew: {
    id: "crew",
    geometry: buildCrewGeometry(),
    material: VEHICLE_MATTE_MATERIAL,
    instancesPerVehicle: 2,
  },
  crewHead: {
    id: "crewHead",
    geometry: buildCrewHeadGeometry(),
    material: VEHICLE_MATTE_MATERIAL,
    instancesPerVehicle: 2,
  },
  cargo: {
    id: "cargo",
    geometry: buildCargoGeometry(),
    material: VEHICLE_MATTE_MATERIAL,
    instancesPerVehicle: 2,
  },
};

interface BodyPlan {
  length: number;
  deckY: number;
  canopyArch: number;
  cabin: boolean;
}

const BODY_PLANS: Record<VehicleType, BodyPlan> = {
  wheelbarrow: { length: 1.05, deckY: 0.44, canopyArch: 0, cabin: false },
  hand_cart: { length: 1.6, deckY: 0.56, canopyArch: 0, cabin: false },
  mule_cart: { length: 2, deckY: 0.6, canopyArch: 0.6, cabin: false },
  horse_cart: { length: 2.2, deckY: 0.66, canopyArch: 0.64, cabin: false },
  ox_cart: { length: 2.5, deckY: 0.7, canopyArch: 0.66, cabin: false },
  camel_caravan: { length: 0, deckY: 0, canopyArch: 0, cabin: false },
  sedan_chair: { length: 0, deckY: 0, canopyArch: 0, cabin: true },
};

interface AnimalSpec {
  height: number;
  shoulder: number;
  gap: number;
}

const ANIMAL_SPECS: Record<AnimalKind, AnimalSpec> = {
  mule: { height: 1.36, shoulder: 0.9, gap: 0.78 },
  horse: { height: 1.6, shoulder: 1.06, gap: 0.9 },
  ox: { height: 1.45, shoulder: 0.96, gap: 0.83 },
  camel: { height: 2.1, shoulder: 1.38, gap: 1.2 },
};

function buildModel(type: VehicleType): VehicleModel {
  const preset = vehiclePreset(type);
  const plan = BODY_PLANS[type];
  const animalKind = preset.animalKind ?? null;
  const animals: SpotPlacement[] = [];
  if (animalKind !== null) {
    const spec = ANIMAL_SPECS[animalKind];
    const scale = spec.height / CANON_ANIMAL_HEIGHT;
    for (let index = 0; index < preset.animals; index += 1) {
      const z =
        type === "camel_caravan"
          ? 0.95 + index * 3.05
          : plan.length / 2 + spec.gap + index * spec.height * 1.8;
      animals.push({ x: 0, z, yaw: 0, scale });
    }
  }

  const shafts: ShaftPlacement[] = [];
  if (type === "sedan_chair") {
    for (const side of [-1, 1]) {
      shafts.push({
        x: side * 0.42,
        y: SEDAN_POLE_Y,
        z: -SEDAN_POLE_LENGTH / 2,
        yaw: 0,
        tilt: 0,
        length: SEDAN_POLE_LENGTH,
      });
    }
  } else if (type === "wheelbarrow") {
    for (const side of [-1, 1]) {
      shafts.push({
        x: side * 0.2,
        y: plan.deckY,
        z: -plan.length / 2 + 0.02,
        yaw: Math.PI,
        tilt: -0.22,
        length: 0.64,
      });
    }
  } else {
    const startZ = plan.length / 2 - 0.06;
    const attachY = plan.deckY - 0.1;
    const headZ = animals.length > 0 ? animals[0].z : plan.length / 2 + 0.9;
    const reachY = animalKind !== null ? ANIMAL_SPECS[animalKind].shoulder : attachY + 0.26;
    const length = Math.max(0.8, headZ - startZ + 0.3);
    const tilt = -Math.atan2(reachY - attachY, length);
    for (const side of [-1, 1]) {
      shafts.push({
        x: side * (preset.width / 2 - 0.12),
        y: attachY,
        z: startZ,
        yaw: -side * 0.045,
        tilt,
        length,
      });
    }
  }

  const crew: SpotPlacement[] = [];
  if (type === "sedan_chair") {
    crew.push({ x: 0, z: SEDAN_POLE_LENGTH / 2 - 0.14, yaw: 0, scale: 1 });
    crew.push({ x: 0, z: -SEDAN_POLE_LENGTH / 2 + 0.14, yaw: 0, scale: 1 });
  } else if (type === "wheelbarrow") {
    crew.push({ x: 0, z: -plan.length / 2 - 0.56, yaw: 0, scale: 1 });
  } else if (type === "hand_cart") {
    crew.push({ x: -0.36, z: plan.length / 2 + 0.5, yaw: 0, scale: 1 });
    crew.push({ x: 0.36, z: plan.length / 2 + 0.5, yaw: 0, scale: 1 });
  } else if (type === "camel_caravan") {
    crew.push({ x: 0, z: 0.95 + 3.05 + 1.35, yaw: 0, scale: 1 });
    crew.push({ x: 1.5, z: 2.3, yaw: 0.2, scale: 1 });
  } else {
    crew.push({ x: preset.width / 2 + 0.55, z: -0.1, yaw: 0.15, scale: 1 });
  }

  const cargo: CargoPlacement[] = [];
  if (plan.length > 0) {
    const scale = Math.min(1, preset.width / 1.55);
    cargo.push({ x: 0, y: plan.deckY + DECK_THICKNESS, z: -plan.length * 0.2, scale });
    cargo.push({ x: 0, y: plan.deckY + DECK_THICKNESS, z: plan.length * 0.22, scale });
  } else if (animalKind !== null) {
    for (const animal of animals) {
      cargo.push({ x: animal.x, y: 1.3 * animal.scale, z: animal.z, scale: 0.92 });
    }
  }

  return {
    type,
    bedWidth: preset.width,
    bedLength: plan.length,
    deckY: plan.deckY,
    canopyArch: plan.canopyArch,
    hasCabin: plan.cabin,
    hasPack: animals.length > 0 && type !== "camel_caravan",
    wheels: preset.wheelRadius > 0 ? preset.wheels : 0,
    wheelRadius: preset.wheelRadius,
    wheelX: preset.width * 0.44,
    wheelZ: type === "wheelbarrow" ? plan.length * 0.36 : -plan.length * 0.12,
    animalKind,
    animalScale: animalKind !== null ? ANIMAL_SPECS[animalKind].height / CANON_ANIMAL_HEIGHT : 1,
    animals,
    shafts,
    crew,
    cargo,
  };
}

function paletteOf(type: VehicleType): VehiclePalette {
  const preset = vehiclePreset(type);
  const wood = new THREE.Color(preset.colour);
  return {
    wood,
    accent: new THREE.Color(preset.accent),
    highlight: wood.clone().lerp(WHITE, 0.45),
  };
}

export const VEHICLE_PALETTES: Record<VehicleType, VehiclePalette> = {
  wheelbarrow: paletteOf("wheelbarrow"),
  hand_cart: paletteOf("hand_cart"),
  mule_cart: paletteOf("mule_cart"),
  horse_cart: paletteOf("horse_cart"),
  ox_cart: paletteOf("ox_cart"),
  camel_caravan: paletteOf("camel_caravan"),
  sedan_chair: paletteOf("sedan_chair"),
};

export const VEHICLE_MODELS: Record<VehicleType, VehicleModel> = {
  wheelbarrow: buildModel("wheelbarrow"),
  hand_cart: buildModel("hand_cart"),
  mule_cart: buildModel("mule_cart"),
  horse_cart: buildModel("horse_cart"),
  ox_cart: buildModel("ox_cart"),
  camel_caravan: buildModel("camel_caravan"),
  sedan_chair: buildModel("sedan_chair"),
};
