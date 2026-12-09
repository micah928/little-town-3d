/**
 * Moving pieces of the stand. Every pose here is copied from a Rapier body or from
 * the simulation status: nothing is keyframed, so a stalled world would freeze the
 * picture too. Wind leaves and the pennant are decoration and are labelled so.
 */

import * as THREE from "three";
import type { RigidBody } from "@dimforge/rapier3d-compat";
import { BRIDGEHEAD_LAYOUT, BRIDGEHEAD_PHYSICS } from "../../simulation/bridgehead-physics/bridgehead-config";
import type { BridgeheadLayout } from "../../simulation/bridgehead-physics/bridgehead-config";
import type { CargoStatus } from "../../simulation/bridgehead-physics/cargo-carry";
import type { BoatStatus } from "../../simulation/bridgehead-physics/river-boat";
import { sampleWaterHeight } from "../../simulation/bridgehead-physics/wave-field";
import type { WaterFieldState } from "../../simulation/bridgehead-physics/wave-field";

const ROPE_POINTS = 12;
const LEAF_COUNT = 40;

/** Soft radial blob used as a contact shadow; the stand draws no shadow maps. */
function createShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, "rgba(255,255,255,0.95)");
    gradient.addColorStop(0.45, "rgba(255,255,255,0.55)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class BridgeheadActors {
  readonly group = new THREE.Group();
  private readonly porters: THREE.Group[] = [];
  private readonly crate = new THREE.Group();
  private readonly boat = new THREE.Group();
  private readonly rope: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly ropePositions = new Float32Array((ROPE_POINTS + 1) * 3);
  private readonly samples: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly leaves: THREE.InstancedMesh;
  private readonly leafSeeds: Float32Array;
  private readonly pennant: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly attachLocal = new THREE.Vector3(-2.15, 0, 0);
  private readonly attachWorld = new THREE.Vector3();
  private readonly spinAxis = new THREE.Vector3(0, 0, 1);
  private readonly layout: BridgeheadLayout;
  private readonly hullSamplePoints: readonly THREE.Vector3[];
  private readonly shadows: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly shadowTexture: THREE.CanvasTexture;

  constructor(layout: BridgeheadLayout = BRIDGEHEAD_LAYOUT) {
    this.layout = layout;
    this.group.name = "bridgehead-actors";
    const cloth = this.own(new THREE.MeshStandardMaterial({ color: "#3d4a5c", roughness: 0.86 }));
    const skin = this.own(new THREE.MeshStandardMaterial({ color: "#c9a181", roughness: 0.8 }));
    const wood = this.own(new THREE.MeshStandardMaterial({ color: "#7a4f2c", roughness: 0.82 }));
    const ropeMaterial = this.own(new THREE.LineBasicMaterial({ color: "#d8c9a2" }));

    const capsule = this.own(new THREE.CapsuleGeometry(0.28, 1.0, 6, 12));
    const head = this.own(new THREE.SphereGeometry(0.19, 12, 8));
    const hat = this.own(new THREE.CylinderGeometry(0.24, 0.26, 0.12, 12));
    for (let index = 0; index < 2; index += 1) {
      const porter = new THREE.Group();
      const body = new THREE.Mesh(capsule, cloth);
      body.castShadow = true;
      porter.add(body);
      const skull = new THREE.Mesh(head, skin);
      skull.position.set(0, 0.74, 0);
      porter.add(skull);
      const brim = new THREE.Mesh(hat, wood);
      brim.position.set(0, 0.88, 0);
      porter.add(brim);
      this.porters.push(porter);
      this.group.add(porter);
    }

    const crateBox = this.own(new THREE.BoxGeometry(0.9, 0.7, 0.9));
    const crateMesh = new THREE.Mesh(crateBox, wood);
    crateMesh.castShadow = true;
    this.crate.add(crateMesh);
    const edgeGeometry = this.own(new THREE.EdgesGeometry(crateBox));
    const edgeMaterial = this.own(new THREE.LineBasicMaterial({ color: "#3a2414" }));
    this.crate.add(new THREE.LineSegments(edgeGeometry, edgeMaterial));
    this.group.add(this.crate);

    const hull = this.own(this.buildHullGeometry());
    const hullMaterial = this.own(new THREE.MeshStandardMaterial({ color: "#5b3f2a", roughness: 0.78 }));
    const hullMesh = new THREE.Mesh(hull, hullMaterial);
    hullMesh.castShadow = true;
    this.boat.add(hullMesh);
    const deck = this.own(new THREE.BoxGeometry(4.0, 0.08, 1.5));
    const deckMesh = new THREE.Mesh(deck, this.own(new THREE.MeshStandardMaterial({ color: "#8a6a45", roughness: 0.85 })));
    deckMesh.position.set(0, 0.28, 0);
    this.boat.add(deckMesh);
    for (const side of [-1, 1] as const) {
      const rail = new THREE.Mesh(this.own(new THREE.BoxGeometry(4.2, 0.12, 0.09)), hullMaterial);
      rail.position.set(0, 0.34, side * 0.84);
      this.boat.add(rail);
    }
    const mast = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.05, 0.06, 2.3, 8)), wood);
    mast.position.set(-1.1, 1.4, 0);
    this.boat.add(mast);
    const pennantGeometry = this.own(new THREE.PlaneGeometry(0.9, 0.34));
    const pennantMaterial = this.own(new THREE.MeshStandardMaterial({ color: "#b8523a", roughness: 0.7, side: THREE.DoubleSide }));
    this.pennant = new THREE.Mesh(pennantGeometry, pennantMaterial);
    this.pennant.position.set(-0.62, 2.3, 0);
    this.boat.add(this.pennant);
    const deckCargo = new THREE.Mesh(this.own(new THREE.BoxGeometry(1.1, 0.6, 0.9)), wood);
    deckCargo.position.set(0.9, 0.62, 0);
    deckCargo.castShadow = true;
    this.boat.add(deckCargo);
    this.group.add(this.boat);

    const boatParams = BRIDGEHEAD_PHYSICS.boat;
    const localPoints: THREE.Vector3[] = [];
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        localPoints.push(new THREE.Vector3(sx * boatParams.length * 0.4, -boatParams.hullHeight / 2, sz * boatParams.width * 0.4));
      }
    }
    this.hullSamplePoints = localPoints;
    const sampleGeometry = this.own(new THREE.SphereGeometry(0.09, 8, 6));
    const sampleMaterial = this.own(new THREE.MeshBasicMaterial({ color: "#7ef0c0" }));
    for (let index = 0; index < 4; index += 1) {
      const marker = new THREE.Mesh(sampleGeometry, sampleMaterial);
      marker.visible = false;
      marker.frustumCulled = false;
      this.samples.push(marker);
      this.group.add(marker);
    }

    const ropeGeometry = new THREE.BufferGeometry();
    ropeGeometry.setAttribute("position", new THREE.BufferAttribute(this.ropePositions, 3));
    this.rope = new THREE.Line(ropeGeometry, ropeMaterial);
    this.rope.frustumCulled = false;
    this.geometries.push(ropeGeometry);
    this.group.add(this.rope);

    this.shadowTexture = createShadowTexture();
    const shadowMaterial = this.own(
      new THREE.MeshBasicMaterial({
        map: this.shadowTexture,
        color: "#111a1f",
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    );
    const shadowGeometry = this.own(new THREE.PlaneGeometry(1, 1));
    shadowGeometry.rotateX(-Math.PI / 2);
    for (let index = 0; index < 4; index += 1) {
      const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
      shadow.renderOrder = 2;
      shadow.frustumCulled = false;
      this.shadows.push(shadow);
      this.group.add(shadow);
    }

    const leafGeometry = this.own(new THREE.PlaneGeometry(0.14, 0.09));
    const leafMaterial = this.own(new THREE.MeshBasicMaterial({ color: "#9fbe6a", side: THREE.DoubleSide }));
    this.leaves = new THREE.InstancedMesh(leafGeometry, leafMaterial, LEAF_COUNT);
    this.leaves.frustumCulled = false;
    this.leafSeeds = new Float32Array(LEAF_COUNT * 3);
    for (let index = 0; index < LEAF_COUNT; index += 1) {
      this.leafSeeds[index * 3] = Math.random() * 8 - 4;
      this.leafSeeds[index * 3 + 1] = 0.4 + Math.random() * 2.4;
      this.leafSeeds[index * 3 + 2] = Math.random() * 10 - 3;
    }
    this.group.add(this.leaves);
  }

  /** Shape: length on X, width on Z, hull height on Y, bow pointing +X. */
  private buildHullGeometry(): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    shape.moveTo(-2.3, -0.9);
    shape.lineTo(1.45, -0.9);
    shape.quadraticCurveTo(2.3, -0.42, 2.3, 0);
    shape.quadraticCurveTo(2.3, 0.42, 1.45, 0.9);
    shape.lineTo(-2.3, 0.9);
    shape.lineTo(-2.3, -0.9);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.62, bevelEnabled: false, curveSegments: 6 });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, -0.31, 0);
    geometry.computeVertexNormals();
    return geometry;
  }

  private own<T extends THREE.BufferGeometry | THREE.Material>(resource: T): T {
    if ((resource as THREE.BufferGeometry).isBufferGeometry) this.geometries.push(resource as THREE.BufferGeometry);
    else this.materials.push(resource as THREE.Material);
    return resource;
  }

  setSamplePointsVisible(visible: boolean): void {
    for (const marker of this.samples) marker.visible = visible;
  }

  /** Copies body poses into the meshes; allocation free. */
  sync(cargo: CargoStatus, boat: BoatStatus, boatBody: RigidBody, porterBodies: readonly RigidBody[], field: WaterFieldState): void {
    porterBodies.forEach((body, index) => {
      const porter = this.porters[index];
      if (!porter) return;
      const at = body.translation();
      porter.position.set(at.x, at.y, at.z);
    });
    this.crate.position.set(cargo.crate.x, cargo.crate.y, cargo.crate.z);

    // Contact shadows: a flat blob keeps the stand readable without shadow maps.
    const shadowY = this.layout.groundTopY + 0.012;
    this.porters.forEach((porter, index) => {
      const shadow = this.shadows[index];
      if (!shadow) return;
      shadow.position.set(porter.position.x, shadowY, porter.position.z);
      shadow.scale.set(0.85, 1, 0.85);
    });
    const crateShadow = this.shadows[2];
    if (crateShadow) {
      const lift = THREE.MathUtils.clamp(cargo.crate.y - 1.55, 0, 1.4);
      crateShadow.position.set(cargo.crate.x, shadowY, cargo.crate.z);
      crateShadow.scale.set(1.5 + lift * 0.55, 1, 1.5 + lift * 0.55);
    }

    const translation = boatBody.translation();
    const rotation = boatBody.rotation();
    this.boat.position.set(translation.x, translation.y, translation.z);
    this.boat.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
    const boatShadow = this.shadows[3];
    if (boatShadow) {
      boatShadow.position.set(translation.x, sampleWaterHeight(translation.x, translation.z, field) + 0.03, translation.z);
      boatShadow.scale.set(5.2, 1, 2.4);
    }

    const { x: boatX, y: boatY, z: boatZ } = translation;
    this.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
    this.samples.forEach((marker, index) => {
      const point = this.hullSamplePoints[index];
      if (!point) return;
      this.position.copy(point).applyQuaternion(this.quaternion);
      marker.position.set(boatX + this.position.x, boatY + this.position.y, boatZ + this.position.z);
      const depth = sampleWaterHeight(marker.position.x, marker.position.z, field) - marker.position.y;
      marker.scale.setScalar(THREE.MathUtils.clamp(0.5 + depth * 3, 0.4, 1.6));
    });

    this.attachWorld.copy(this.attachLocal).applyQuaternion(this.quaternion);
    const bowX = boatX + this.attachWorld.x;
    const bowY = boatY + this.attachWorld.y;
    const bowZ = boatZ + this.attachWorld.z;
    const post = this.layout.mooringPost;
    const sag = THREE.MathUtils.clamp(0.26 - boat.ropeTension / 2600, 0.02, 0.26);
    for (let index = 0; index <= ROPE_POINTS; index += 1) {
      const t = index / ROPE_POINTS;
      const dip = Math.sin(Math.PI * t) * sag * 2;
      const offset = index * 3;
      this.ropePositions[offset] = THREE.MathUtils.lerp(post.x, bowX, t);
      this.ropePositions[offset + 1] = THREE.MathUtils.lerp(post.y, bowY, t) - dip;
      this.ropePositions[offset + 2] = THREE.MathUtils.lerp(post.z, bowZ, t);
    }
    this.rope.geometry.attributes.position.needsUpdate = true;
    this.rope.geometry.computeBoundingSphere();

    // Decoration only: leaves and the pennant lean with the wind field, they are
    // not simulated and the report does not count them as physics evidence.
    const strength = field.windEnabled ? field.windStrength : 0;
    this.pennant.rotation.y = Math.atan2(field.windDirZ, field.windDirX) - Math.PI / 2;
    this.pennant.scale.x = 0.35 + strength * 2.4 + Math.sin(field.time * 5.5) * 0.04 * strength;
    this.leaves.visible = strength > 0.001;
    if (this.leaves.visible) {
      const drift = 2.6 * strength;
      for (let index = 0; index < LEAF_COUNT; index += 1) {
        const seedX = this.leafSeeds[index * 3];
        const seedY = this.leafSeeds[index * 3 + 1];
        const seedZ = this.leafSeeds[index * 3 + 2];
        const travel = field.time * drift * 2.2;
        const wrapped = (seedX + travel + field.windDirX * travel) % 9;
        const x = 2 + wrapped;
        const z = 2 + seedZ * 0.9 + field.windDirZ * travel * 0.6;
        const wobble = Math.sin(field.time * 2.1 + index) * 0.25;
        this.position.set(x, 0.6 + seedY + wobble, z);
        this.quaternion.setFromAxisAngle(this.spinAxis, field.time * 3 + index);
        this.matrix.compose(this.position, this.quaternion, this.scale.setScalar(1));
        this.leaves.setMatrixAt(index, this.matrix);
      }
      this.leaves.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.leaves.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.shadowTexture.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.group.clear();
    this.porters.length = 0;
    this.samples.length = 0;
  }
}
