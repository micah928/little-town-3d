import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useSimulationStore } from "../store/useSimulationStore";
import {
  DRAGON_BOAT_CAPACITY,
  DRAGON_SEATS_PER_SIDE,
  planDragonBoats,
} from "./dragon-boat-plan";
import { BOAT_WATERLINE_Y } from "./boat-parts";

/** Seconds between reads of the race roster; the pose itself is per frame. */
const REFRESH_SECONDS = 0.4;
const STROKE_HZ = 1.55;
const TEAM_COLORS = ["#c94f3d", "#3f7fa8", "#d8a24a", "#6d8c52"];

/**
 * Dragon heads, tails, hull stripes and rowing crews for today's racers.
 *
 * The fleet itself stays with BoatRenderer: this layer only decorates the hulls
 * the water event director has entered, so the moment the race ends the heads
 * come off and the same boats go back to hauling cargo. Six instanced meshes
 * cover eight boats, and no boat here owns a light.
 */
export function DragonBoats() {
  const lacquer = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#9c2b1c",
        roughness: 0.55,
        metalness: 0.05,
        flatShading: true,
      }),
    [],
  );
  const trim = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#d8a24a",
        emissive: "#6b4715",
        emissiveIntensity: 0.3,
        roughness: 0.6,
        metalness: 0.25,
        flatShading: true,
      }),
    [],
  );
  const rower = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#a8502f", roughness: 0.85, metalness: 0, flatShading: true }),
    [],
  );
  const oar = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#6a4c32", roughness: 0.9, metalness: 0, side: THREE.DoubleSide }),
    [],
  );
  const flag = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.82, metalness: 0, side: THREE.DoubleSide, flatShading: true }),
    [],
  );

  const geometry = useMemo(
    () => ({
      head: dragonHead(),
      eye: dragonEyes(),
      tail: dragonTail(),
      body: paddlerBody(),
      drummer: paddlerBody(),
      drum: dragonDrum(),
      flag: dragonFlag(),
      paddle: paddleBlade(),
      skin: new THREE.BoxGeometry(1, 1, 1),
    }),
    [],
  );

  const heads = useRef<THREE.InstancedMesh>(null);
  const eyes = useRef<THREE.InstancedMesh>(null);
  const tails = useRef<THREE.InstancedMesh>(null);
  const bodies = useRef<THREE.InstancedMesh>(null);
  const paddles = useRef<THREE.InstancedMesh>(null);
  const skins = useRef<THREE.InstancedMesh>(null);
  const drums = useRef<THREE.InstancedMesh>(null);
  const drummers = useRef<THREE.InstancedMesh>(null);
  const flags = useRef<THREE.InstancedMesh>(null);
  const teamColor = useMemo(() => new THREE.Color(), []);
  const elapsed = useRef(0);
  const roster = useRef<{ ids: string[]; at: number }>({ ids: [], at: -1 });

  useEffect(() => {
    return () => {
      lacquer.dispose();
      trim.dispose();
      rower.dispose();
      oar.dispose();
      flag.dispose();
      for (const part of Object.values(geometry)) part.dispose();
    };
  }, [lacquer, trim, rower, oar, flag, geometry]);

  useFrame((_, delta) => {
    const headMesh = heads.current;
    const eyeMesh = eyes.current;
    const tailMesh = tails.current;
    const bodyMesh = bodies.current;
    const paddleMesh = paddles.current;
    const skinMesh = skins.current;
    const drumMesh = drums.current;
    const drummerMesh = drummers.current;
    const flagMesh = flags.current;
    if (!headMesh || !eyeMesh || !tailMesh || !bodyMesh || !paddleMesh || !skinMesh) return;
    if (!drumMesh || !drummerMesh || !flagMesh) return;

    elapsed.current += delta;
    const seconds = elapsed.current;
    const simulation = useSimulationStore.getState().simulation;
    if (!simulation) return;

    if (seconds - roster.current.at >= REFRESH_SECONDS) {
      roster.current = { ids: simulation.waterEvents.racingBoatIds(), at: seconds };
    }
    const ids = roster.current.ids;
    if (ids.length === 0) {
      writeCount(headMesh, 0);
      writeCount(eyeMesh, 0);
      writeCount(tailMesh, 0);
      writeCount(bodyMesh, 0);
      writeCount(paddleMesh, 0);
      writeCount(skinMesh, 0);
      writeCount(drumMesh, 0);
      writeCount(drummerMesh, 0);
      writeCount(flagMesh, 0);
      return;
    }

    const transforms = simulation.engine.boatTransforms();
    const byId = new Map(transforms.map((item) => [item.boatId, item]));
    const poses = planDragonBoats(transforms, ids);
    const stroke = Math.sin(seconds * Math.PI * 2 * STROKE_HZ);
    let boats = 0;
    let rowers = 0;
    let oars = 0;

    for (const pose of poses) {
      const transform = byId.get(pose.boatId);
      if (!transform) continue;
      const root = rootMatrix(transform.position, transform.heading);
      const head = new THREE.Matrix4().compose(
        new THREE.Vector3(0, pose.head.y, pose.head.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, 0, 0)),
        new THREE.Vector3(pose.head.scale, pose.head.scale, pose.head.scale),
      );
      headMesh.setMatrixAt(boats, new THREE.Matrix4().multiplyMatrices(root, head));
      eyeMesh.setMatrixAt(boats, new THREE.Matrix4().multiplyMatrices(root, head));
      writePart(
        tailMesh,
        boats,
        root,
        new THREE.Vector3(0, pose.tail.y, pose.tail.z),
        new THREE.Euler(0.12, 0, 0),
        pose.tail.scale,
      );
      pose.stripes.forEach((stripe, index) => {
        const local = new THREE.Matrix4().compose(
          new THREE.Vector3(stripe.x, stripe.y, 0),
          new THREE.Quaternion(),
          new THREE.Vector3(stripe.sx, stripe.sy, stripe.sz),
        );
        skinMesh.setMatrixAt(boats * 2 + index, new THREE.Matrix4().multiplyMatrices(root, local));
      });
      writePart(
        drumMesh,
        boats,
        root,
        new THREE.Vector3(0, pose.drum.y, pose.drum.z),
        new THREE.Euler(0, 0, 0),
        pose.drum.scale,
      );
      writePart(
        drummerMesh,
        boats,
        root,
        new THREE.Vector3(0, pose.drummer.y, pose.drummer.z),
        new THREE.Euler(-0.16, 0, 0),
        pose.drummer.scale,
      );
      pose.flags.forEach((item, index) => {
        writePart(
          flagMesh,
          boats * 2 + index,
          root,
          new THREE.Vector3(item.x, item.y, item.z),
          new THREE.Euler(0, 0, 0),
          item.scale,
        );
        flagMesh.setColorAt(boats * 2 + index, teamColor.set(TEAM_COLORS[item.variant]));
      });
      for (const seat of pose.seats) {
        writePart(
          bodyMesh,
          rowers,
          root,
          new THREE.Vector3(seat.x, seat.y, seat.z),
          new THREE.Euler(-0.18 - stroke * 0.12, 0, 0),
          seat.scale,
        );
        const pivot = new THREE.Matrix4().compose(
          new THREE.Vector3(seat.x, seat.y + 0.06 * seat.scale, seat.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, seat.side > 0 ? 0 : Math.PI, 0)),
          new THREE.Vector3(seat.side > 0 ? seat.scale : -seat.scale, seat.scale, seat.scale),
        );
        const blade = new THREE.Matrix4().compose(
          new THREE.Vector3(0, 0, 0),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.32 + stroke * 0.26)),
          new THREE.Vector3(1, 1, 1),
        );
        paddleMesh.setMatrixAt(oars, new THREE.Matrix4().multiplyMatrices(root, pivot).multiply(blade));
        rowers += 1;
        oars += 1;
      }
      boats += 1;
    }

    finish(headMesh, boats);
    finish(eyeMesh, boats);
    finish(tailMesh, boats);
    finish(skinMesh, boats * 2);
    finish(bodyMesh, rowers);
    finish(paddleMesh, oars);
    finish(drumMesh, boats);
    finish(drummerMesh, boats);
    finish(flagMesh, boats * 2);
    if (flagMesh.instanceColor) flagMesh.instanceColor.needsUpdate = true;
  });

  // Boats used to cast shadows. They are the only moving casters in the town, and
  // a moving caster forces a shadow refresh that costs ~30 ms per refresh; the
  // trade taken in lesson 6 is no boat shadow.
  return (
    <group name="dragon-boats">
      <instancedMesh ref={heads} name="dragon-heads" args={[geometry.head, lacquer, DRAGON_BOAT_CAPACITY]} frustumCulled={false} />
      <instancedMesh ref={eyes} name="dragon-eyes" args={[geometry.eye, trim, DRAGON_BOAT_CAPACITY]} frustumCulled={false} />
      <instancedMesh ref={tails} name="dragon-tails" args={[geometry.tail, lacquer, DRAGON_BOAT_CAPACITY]} frustumCulled={false} />
      <instancedMesh
        ref={skins}
        name="dragon-hull-stripes"
        args={[geometry.skin, lacquer, DRAGON_BOAT_CAPACITY * 2]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={bodies}
        name="dragon-rowers"
        args={[geometry.body, rower, DRAGON_BOAT_CAPACITY * DRAGON_SEATS_PER_SIDE * 2]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={paddles}
        name="dragon-paddles"
        args={[geometry.paddle, oar, DRAGON_BOAT_CAPACITY * DRAGON_SEATS_PER_SIDE * 2]}
        frustumCulled={false}
      />
      <instancedMesh ref={drums} name="dragon-drums" args={[geometry.drum, trim, DRAGON_BOAT_CAPACITY]} frustumCulled={false} />
      <instancedMesh ref={drummers} name="dragon-drummers" args={[geometry.drummer, rower, DRAGON_BOAT_CAPACITY]} frustumCulled={false} />
      <instancedMesh ref={flags} name="dragon-flags" args={[geometry.flag, flag, DRAGON_BOAT_CAPACITY * 2]} frustumCulled={false} />
    </group>
  );
}

function writeCount(mesh: THREE.InstancedMesh, count: number): void {
  mesh.count = count;
  mesh.visible = count > 0;
}

function finish(mesh: THREE.InstancedMesh, count: number): void {
  mesh.count = count;
  mesh.visible = count > 0;
  mesh.instanceMatrix.needsUpdate = true;
}

function rootMatrix(position: { x: number; y: number; z: number }, heading: number): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(position.x, position.y + BOAT_WATERLINE_Y, position.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, heading, 0)),
    new THREE.Vector3(1, 1, 1),
  );
}

function writePart(
  mesh: THREE.InstancedMesh,
  index: number,
  root: THREE.Matrix4,
  localPosition: THREE.Vector3,
  localRotation: THREE.Euler,
  scale: number,
): void {
  if (index >= mesh.instanceMatrix.count) return;
  const local = new THREE.Matrix4().compose(
    localPosition,
    new THREE.Quaternion().setFromEuler(localRotation),
    new THREE.Vector3(scale, scale, scale),
  );
  mesh.setMatrixAt(index, new THREE.Matrix4().multiplyMatrices(root, local));
}

function placed(
  geometry: THREE.BufferGeometry,
  position: [number, number, number],
  rotation: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
): THREE.BufferGeometry {
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3(...scale),
  );
  const copy = geometry.clone();
  copy.applyMatrix4(matrix);
  return copy;
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geometry = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  return geometry ?? new THREE.BufferGeometry();
}

/** Skull, snout, jaw, brow horns and ears, authored for a 16 m hull. */
function dragonHead(): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cone = new THREE.ConeGeometry(1, 1, 6);
  return merged([
    // Skull, long snout and a dropped jaw: the mouth stays open so the head
    // reads as a dragon even at 150 m, where the horns are a few pixels tall.
    placed(box, [0, 0, 0], [0, 0, 0], [0.66, 0.54, 0.92]),
    placed(box, [0, -0.04, 0.82], [-0.06, 0, 0], [0.44, 0.3, 1.02]),
    placed(box, [0, -0.34, 0.7], [0.14, 0, 0], [0.36, 0.12, 0.88]),
    placed(box, [0, -0.22, 0.16], [0, 0, 0], [0.4, 0.1, 0.7]),
    // Horns sweep back over the neck, then a mane of spikes.
    placed(cone, [-0.24, 0.4, -0.1], [-0.35, 0, 0.35], [0.11, 0.72, 0.11]),
    placed(cone, [0.24, 0.4, -0.1], [-0.35, 0, -0.35], [0.11, 0.72, 0.11]),
    placed(cone, [0, 0.3, -0.5], [-1.1, 0, 0], [0.16, 0.5, 0.16]),
    placed(cone, [-0.2, 0.16, -0.44], [-1.0, 0, 0.5], [0.12, 0.4, 0.12]),
    placed(cone, [0.2, 0.16, -0.44], [-1.0, 0, -0.5], [0.12, 0.4, 0.12]),
    // Ears and whiskers.
    placed(cone, [-0.34, 0.14, 0.12], [0, 0, 0.95], [0.07, 0.24, 0.07]),
    placed(cone, [0.34, 0.14, 0.12], [0, 0, -0.95], [0.07, 0.24, 0.07]),
    placed(box, [-0.18, -0.16, 1.3], [0.3, 0.4, 0], [0.05, 0.05, 0.8]),
    placed(box, [0.18, -0.16, 1.3], [0.3, -0.4, 0], [0.05, 0.05, 0.8]),
  ]);
}

/** Two gold eyes, as their own mesh so they can carry an emissive material. */
function dragonEyes(): THREE.BufferGeometry {
  const eye = new THREE.SphereGeometry(1, 8, 6);
  return merged([
    placed(eye, [-0.3, 0.32, 0.52], [0, 0, 0], [0.075, 0.075, 0.075]),
    placed(eye, [0.3, 0.32, 0.52], [0, 0, 0], [0.075, 0.075, 0.075]),
  ]);
}

/** A tapering tail with a raised fin. */
function dragonTail(): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1);
  return merged([
    placed(box, [0, 0, 0.35], [0.3, 0, 0], [0.34, 0.34, 0.9]),
    placed(box, [0, 0.34, -0.15], [0.62, 0, 0], [0.42, 0.06, 0.62]),
    placed(box, [0, 0.62, -0.38], [0.5, 0, 0], [0.26, 0.05, 0.42]),
  ]);
}

/** A seated rower: robe, shoulders, head and a shallow hat. */
function paddlerBody(): THREE.BufferGeometry {
  const robe = new THREE.CylinderGeometry(0.14, 0.19, 0.42, 6);
  const head = new THREE.SphereGeometry(0.1, 6, 4);
  const hat = new THREE.ConeGeometry(0.17, 0.09, 6);
  return merged([
    placed(robe, [0, 0, 0]),
    placed(head, [0, 0.3, 0]),
    placed(hat, [0, 0.4, 0]),
  ]);
}

/** A lacquered drum on a short frame, sized for the same 16 m reference hull. */
function dragonDrum(): THREE.BufferGeometry {
  const shell = new THREE.CylinderGeometry(0.34, 0.3, 0.28, 10);
  const rim = new THREE.TorusGeometry(0.33, 0.025, 4, 10);
  const leg = new THREE.BoxGeometry(1, 1, 1);
  return merged([
    placed(shell, [0, 0.14, 0]),
    placed(rim, [0, 0.28, 0], [Math.PI / 2, 0, 0]),
    placed(leg, [0, 0.05, -0.3], [0.35, 0, 0], [0.06, 0.22, 0.06]),
    placed(leg, [0, 0.05, 0.3], [-0.35, 0, 0], [0.06, 0.22, 0.06]),
  ]);
}

/** Pole and pennant, authored from the gunnel upward along +x for the cloth. */
function dragonFlag(): THREE.BufferGeometry {
  const pole = new THREE.CylinderGeometry(0.045, 0.055, 2.4, 5);
  const cloth = new THREE.PlaneGeometry(1.05, 0.68);
  const finial = new THREE.ConeGeometry(0.09, 0.2, 5);
  return merged([
    placed(pole, [0, 1.2, 0]),
    placed(finial, [0, 2.46, 0]),
    placed(cloth, [0.58, 1.92, 0]),
  ]);
}

/** Shaft and blade, authored along +x starting at the gunnel pivot. */
function paddleBlade(): THREE.BufferGeometry {
  const shaft = new THREE.BoxGeometry(1, 1, 1);
  return merged([
    placed(shaft, [0.6, 0, 0], [0, 0, 0], [1.15, 0.045, 0.045]),
    placed(shaft, [1.28, -0.06, 0], [0, 0, 0.18], [0.34, 0.026, 0.2]),
  ]);
}
