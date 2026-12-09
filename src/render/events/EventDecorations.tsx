import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useSimulationStore } from "../store/useSimulationStore";
import { useTownStore } from "../store/useTownStore";
import { planFestivalBankStalls, planFestivalSignatures, signatureColor, SIGNATURE_LIMIT, type FestivalBankStall, type FestivalSignature } from "./festival-signatures";
import { planFestivalArea } from "../../simulation/events/festival-area";
import {
  BANNER_LIMIT,
  LANTERN_LIMIT,
  POST_LIMIT,
  STAGE_LIMIT,
  STRING_LIMIT,
  WINDOW_LIGHT_LIMIT,
  planEventDecorations,
  type DecorationAnchor,
  type DecorationSpan,
} from "./event-decorations";
import { venueCentre } from "./venue-centre";
import { BLOOM_LAYER } from "../postprocessing/bloom-layer";
import { solarState } from "../environment/sky/solar";
import { dayOfYear } from "../environment/sky/sky-direction";

/** Seconds between reads; decorations follow the event clock, not the frame clock. */
const REFRESH_SECONDS = 0.5;
const LANTERN_Y = 3.35;
const POST_HEIGHT = 4.8;
const BANNER_Y = 3.5;
const CORD_Y = 4.18;
const TASSEL_Y = 2.94;
const STRING_Y = 4.55;
const WINDOW_Y = 2.3;

const BODY = new THREE.CylinderGeometry(0.24, 0.3, 0.46, 8);
const CAP = new THREE.CylinderGeometry(0.17, 0.17, 0.07, 8);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const WINDOW = new THREE.PlaneGeometry(1.3, 1);

/**
 * Lanterns, banners and stages for whatever is on today.
 *
 * A lantern is three instanced parts — eight-sided paper body, two lacquered
 * caps, a hanging tassel — plus its cord. Nine hundred lanterns would still be
 * nine draw calls and no point lights: the glow is emissive, and the street is
 * lit by the four lamps the venue layer owns. The planner owns the positions,
 * the event layer owns the lifetimes, so nothing survives the closing minute.
 */
export function EventDecorations() {
  const bodyMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#b2321f",
        emissive: "#ff5c26",
        emissiveIntensity: 0.55,
        roughness: 0.62,
        metalness: 0,
        flatShading: true,
      }),
    [],
  );
  const capMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#3b2a20", roughness: 0.85, metalness: 0.1, flatShading: true }),
    [],
  );
  const cordMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#3a2c22", roughness: 0.95, metalness: 0 }),
    [],
  );
  const tasselMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#d9a95f",
        emissive: "#6b4715",
        emissiveIntensity: 0.35,
        roughness: 0.8,
        metalness: 0,
      }),
    [],
  );
  const windowMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#ffc879",
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );
  const postMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#6d5236", roughness: 0.9, metalness: 0, flatShading: true }),
    [],
  );
  const bannerMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#b8382f", roughness: 0.85, metalness: 0, flatShading: true }),
    [],
  );
  const stageMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#8c6a44", roughness: 0.9, metalness: 0, flatShading: true }),
    [],
  );
  const signatureMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.78, metalness: 0, emissive: "#2b1608", emissiveIntensity: 0.22, flatShading: true }),
    [],
  );
  const bankCounterMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#9b7249", roughness: 0.9, metalness: 0, flatShading: true }),
    [],
  );
  const bankAwningMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#a93b2c", roughness: 0.82, metalness: 0, flatShading: true }),
    [],
  );
  // A paper lantern's halo: one additive sprite per lantern instead of a
  // post-processing pass, so the glow costs a single draw call and no HDR target.
  const glowMap = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) {
      const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 32);
      gradient.addColorStop(0, "rgba(255,222,168,0.95)");
      gradient.addColorStop(0.35, "rgba(255,176,96,0.45)");
      gradient.addColorStop(1, "rgba(255,140,60,0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  const glowMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: glowMap,
        color: "#ffd9a0",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [glowMap],
  );
  const glowGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const lanterns = useRef<THREE.InstancedMesh>(null);
  const glows = useRef<THREE.InstancedMesh>(null);
  const glowAnchors = useRef<readonly DecorationAnchor[]>([]);
  const moonDim = useRef(1);
  const cameraQuaternion = useRef(new THREE.Quaternion());
  const caps = useRef<THREE.InstancedMesh>(null);
  const cords = useRef<THREE.InstancedMesh>(null);
  const tassels = useRef<THREE.InstancedMesh>(null);
  const strings = useRef<THREE.InstancedMesh>(null);
  const windows = useRef<THREE.InstancedMesh>(null);
  const posts = useRef<THREE.InstancedMesh>(null);
  const banners = useRef<THREE.InstancedMesh>(null);
  const stages = useRef<THREE.InstancedMesh>(null);
  const signatures = useRef<THREE.InstancedMesh>(null);
  const bankCounters = useRef<THREE.InstancedMesh>(null);
  const bankAwnings = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const elapsed = useRef(0);
  const swayClock = useRef(0);
  const bannerAnchors = useRef<readonly DecorationAnchor[]>([]);

  // The halo is the bloom source, not the paper body beside it: the body is lit
  // by the scene, so it dims honestly during the day, while a halo left on the
  // layer at noon would glow against the sun. Opacity already fades it to zero.
  useEffect(() => {
    glows.current?.layers.enable(BLOOM_LAYER);
  }, []);

  useEffect(() => {
    return () => {
      bodyMaterial.dispose();
      capMaterial.dispose();
      cordMaterial.dispose();
      tasselMaterial.dispose();
      windowMaterial.dispose();
      postMaterial.dispose();
      bannerMaterial.dispose();
      stageMaterial.dispose();
      signatureMaterial.dispose();
      bankCounterMaterial.dispose();
      bankAwningMaterial.dispose();
      glowMaterial.dispose();
      glowGeometry.dispose();
      glowMap.dispose();
    };
  }, [
    bodyMaterial,
    capMaterial,
    cordMaterial,
    tasselMaterial,
    windowMaterial,
    postMaterial,
    bannerMaterial,
    stageMaterial,
    signatureMaterial,
    bankCounterMaterial,
    bankAwningMaterial,
    glowMaterial,
    glowGeometry,
    glowMap,
  ]);

  useFrame((state, delta) => {
    const bodyMesh = lanterns.current;
    const capMesh = caps.current;
    const cordMesh = cords.current;
    const tasselMesh = tassels.current;
    const stringMesh = strings.current;
    const windowMesh = windows.current;
    const postMesh = posts.current;
    const bannerMesh = banners.current;
    const stageMesh = stages.current;
    const signatureMesh = signatures.current;
    const bankCounterMesh = bankCounters.current;
    const bankAwningMesh = bankAwnings.current;
    const glowMesh = glows.current;
    cameraQuaternion.current.copy(state.camera.quaternion);
    if (
      !bodyMesh ||
      !capMesh ||
      !cordMesh ||
      !tasselMesh ||
      !stringMesh ||
      !windowMesh ||
      !postMesh ||
      !bannerMesh ||
      !stageMesh ||
      !signatureMesh ||
      !bankCounterMesh ||
      !bankAwningMesh ||
      !glowMesh
    ) {
      return;
    }
    const halo = glowAnchors.current;
    if (halo.length > 0) {
      const engine = useSimulationStore.getState().simulation?.engine;
      const totalMinutes = engine?.clock.totalMinutes ?? 12 * 60;
      const minuteOfDay = ((totalMinutes % 1440) + 1440) % 1440;
      const calendar = engine?.clock.time.calendar;
      const night = solarState(minuteOfDay, calendar ? dayOfYear(calendar.gregorian) : 1).nightFactor;
      glowMaterial.opacity = 0.6 * night * moonDim.current;
      glowMesh.visible = night > 0.02;
      for (let index = 0; index < halo.length; index += 1) {
        const anchor = halo[index];
        dummy.position.set(anchor.x, LANTERN_Y, anchor.z);
        dummy.quaternion.copy(cameraQuaternion.current);
        dummy.scale.set(1.9, 1.9, 1.9);
        dummy.updateMatrix();
        glowMesh.setMatrixAt(index, dummy.matrix);
      }
      dummy.quaternion.identity();
      glowMesh.count = halo.length;
      glowMesh.instanceMatrix.needsUpdate = true;
    }
    elapsed.current += delta;
    swayClock.current += delta;
    // Cloth answers the wind every frame, not twice a second.
    const flapping = bannerAnchors.current;
    if (flapping.length > 0) {
      for (let index = 0; index < flapping.length; index += 1) {
        const anchor = flapping[index];
        dummy.position.set(anchor.x, BANNER_Y, anchor.z);
        dummy.rotation.set(0, anchor.rotation, Math.sin(swayClock.current * 1.7 + index * 1.3) * 0.07);
        dummy.scale.set(0.9, 1.5, 0.08);
        dummy.updateMatrix();
        bannerMesh.setMatrixAt(index, dummy.matrix);
      }
      bannerMesh.instanceMatrix.needsUpdate = true;
    }
    if (elapsed.current < REFRESH_SECONDS) return;
    elapsed.current = 0;

    const simulation = useSimulationStore.getState().simulation;
    const snapshot = useSimulationStore.getState().snapshot;
    if (!simulation) return;
    const world = useTownStore.getState().world;
    let moonPriority = 0;
    let nightBoost = 0;
    // The snapshot already carries the presentation rows; do not rescan four calendar years here.
    for (const state of snapshot?.festivalPresentation ?? []) {
      if (state.phase !== "active") continue;
      moonPriority = Math.max(moonPriority, state.profile.lighting.moonPriority);
      nightBoost = Math.max(nightBoost, state.profile.lighting.nightBoost);
    }
    // Mid-autumn keeps the moon as the brightest thing in the sky: the paper
    // lanterns step back instead of competing with it.
    moonDim.current = 1 - 0.45 * moonPriority;
    bodyMaterial.emissiveIntensity = 0.55 * moonDim.current * (1 + 0.15 * Math.max(0, nightBoost - 1));
    tasselMaterial.emissiveIntensity = 0.35 * moonDim.current;
    windowMaterial.opacity = 0.9 * (1 - 0.35 * moonPriority);
    const plan = planEventDecorations({
      events: simulation.events.all(),
      stalls: simulation.engine.stallSnapshot() ?? [],
      buildings: world.buildings.map((building) => ({
        x: building.position.x,
        z: building.position.z,
        rotation: building.rotation,
        width: building.width,
        depth: building.depth,
      })),
      venueCentre: (venueId) => venueCentre(world, venueId),
    });

    const festivalArea = planFestivalArea(world);
    const bankPlan = planFestivalBankStalls({ events: simulation.events.all(), area: festivalArea });
    const lanternAnchors = [
      ...plan.lanterns,
      ...bankPlan.map((stall) => ({ x: stall.x, z: stall.z, rotation: stall.rotation })),
    ].slice(0, LANTERN_LIMIT);
    writeAnchors(bodyMesh, lanternAnchors, LANTERN_Y, 1, 1, 1, dummy);
    glowAnchors.current = lanternAnchors;
    writeCaps(capMesh, lanternAnchors, dummy);
    writeAnchors(cordMesh, lanternAnchors, CORD_Y, 0.024, 1.3, 0.024, dummy);
    writeAnchors(tasselMesh, lanternAnchors, TASSEL_Y, 0.06, 0.36, 0.06, dummy);
    writeStrings(stringMesh, plan.strings, dummy);
    writeAnchors(windowMesh, plan.windowLights, WINDOW_Y, 1, 1, 1, dummy);
    writeAnchors(postMesh, plan.posts, POST_HEIGHT / 2, 0.14, POST_HEIGHT, 0.14, dummy);
    writeAnchors(bannerMesh, plan.banners, BANNER_Y, 0.9, 1.5, 0.08, dummy);
    bannerAnchors.current = plan.banners;
    writeStages(stageMesh, plan.stages, dummy);
    const signaturePlan = planFestivalSignatures({
      events: simulation.events.all(),
      venueCentre: (venueId) => venueCentre(world, venueId),
      stalls: simulation.engine.stallSnapshot() ?? [],
      bankCentres: [festivalArea?.north?.point, festivalArea?.south?.point].filter((point): point is { x: number; z: number } => !!point),
    });
    writeSignatures(signatureMesh, signaturePlan, dummy);
    writeBankStalls(bankCounterMesh, bankAwningMesh, bankPlan, dummy);
    (window as unknown as { __ltFestivalDecorDebug?: unknown }).__ltFestivalDecorDebug = {
      lanterns: lanternAnchors.length,
      posts: plan.posts.length,
      banners: plan.banners.length,
      stages: plan.stages.length,
      windowLights: plan.windowLights.length,
      signatures: signaturePlan.length,
      signatureKinds: [...new Set(signaturePlan.map((entry) => entry.kind))],
      bankStalls: bankPlan.length,
    };
  });

  return (
    <group name="event-decorations">
      <instancedMesh
        ref={glows}
        name="festival-lantern-halos"
        args={[glowGeometry, glowMaterial, LANTERN_LIMIT]}
        frustumCulled={false}
        renderOrder={3}
      />
      <instancedMesh
        ref={lanterns}
        name="festival-lanterns"
        args={[BODY, bodyMaterial, LANTERN_LIMIT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={caps}
        name="festival-lantern-caps"
        args={[CAP, capMaterial, LANTERN_LIMIT * 2]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={cords}
        name="festival-lantern-cords"
        args={[BOX, cordMaterial, LANTERN_LIMIT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={tassels}
        name="festival-lantern-tassels"
        args={[BOX, tasselMaterial, LANTERN_LIMIT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={strings}
        name="festival-lantern-strings"
        args={[BOX, cordMaterial, STRING_LIMIT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={windows}
        name="festival-window-lights"
        args={[WINDOW, windowMaterial, WINDOW_LIGHT_LIMIT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={posts}
        name="festival-posts"
        args={[BOX, postMaterial, POST_LIMIT]}
        frustumCulled={false}
        castShadow
      />
      <instancedMesh
        ref={banners}
        name="festival-banners"
        args={[BOX, bannerMaterial, BANNER_LIMIT]}
        frustumCulled={false}
        castShadow
      />
      <instancedMesh
        ref={stages}
        name="festival-stages"
        args={[BOX, stageMaterial, STAGE_LIMIT]}
        frustumCulled={false}
        castShadow
      />
      <instancedMesh
        ref={signatures}
        name="festival-signatures"
        args={[BOX, signatureMaterial, SIGNATURE_LIMIT]}
        frustumCulled={false}
        castShadow
      />
      <instancedMesh
        ref={bankCounters}
        name="festival-bank-counters"
        args={[BOX, bankCounterMaterial, 24]}
        frustumCulled={false}
        castShadow
      />
      <instancedMesh
        ref={bankAwnings}
        name="festival-bank-awnings"
        args={[BOX, bankAwningMaterial, 24]}
        frustumCulled={false}
        castShadow
      />
    </group>
  );
}

/** One matrix per anchor: unit geometry scaled to a lantern, pole or banner. */
function writeAnchors(
  mesh: THREE.InstancedMesh,
  anchors: readonly DecorationAnchor[],
  y: number,
  width: number,
  height: number,
  depth: number,
  dummy: THREE.Object3D,
): void {
  const drawn = Math.min(anchors.length, mesh.instanceMatrix.count);
  for (let index = 0; index < drawn; index += 1) {
    const anchor = anchors[index];
    dummy.position.set(anchor.x, y, anchor.z);
    dummy.rotation.set(0, anchor.rotation, 0);
    dummy.scale.set(width, height, depth);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }
  mesh.count = drawn;
  mesh.visible = drawn > 0;
  mesh.instanceMatrix.needsUpdate = true;
}

/** Two lacquered caps per lantern: one above the paper, one below. */
function writeCaps(mesh: THREE.InstancedMesh, anchors: readonly DecorationAnchor[], dummy: THREE.Object3D): void {
  const drawn = Math.min(anchors.length, Math.floor(mesh.instanceMatrix.count / 2));
  for (let index = 0; index < drawn; index += 1) {
    const anchor = anchors[index];
    for (let end = 0; end < 2; end += 1) {
      dummy.position.set(anchor.x, LANTERN_Y + (end === 0 ? 0.265 : -0.265), anchor.z);
      dummy.rotation.set(0, anchor.rotation, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(index * 2 + end, dummy.matrix);
    }
  }
  mesh.count = drawn * 2;
  mesh.visible = drawn > 0;
  mesh.instanceMatrix.needsUpdate = true;
}

/** A rope from pole to pole, as one stretched box per span. */
function writeStrings(mesh: THREE.InstancedMesh, spans: readonly DecorationSpan[], dummy: THREE.Object3D): void {
  const drawn = Math.min(spans.length, mesh.instanceMatrix.count);
  for (let index = 0; index < drawn; index += 1) {
    const span = spans[index];
    const dx = span.x2 - span.x1;
    const dz = span.z2 - span.z1;
    const length = Math.hypot(dx, dz);
    if (length < 0.5) continue;
    dummy.position.set((span.x1 + span.x2) / 2, STRING_Y, (span.z1 + span.z2) / 2);
    // A box's local +x maps to (cos, -sin) after rotateY, so the heading is atan2(-dz, dx).
    dummy.rotation.set(0, Math.atan2(-dz, dx), 0);
    dummy.scale.set(length, 0.03, 0.03);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }
  mesh.count = drawn;
  mesh.visible = drawn > 0;
  mesh.instanceMatrix.needsUpdate = true;
}

function writeStages(
  mesh: THREE.InstancedMesh,
  stages: readonly { x: number; z: number; rotation: number; width: number; depth: number }[],
  dummy: THREE.Object3D,
): void {
  const drawn = Math.min(stages.length, mesh.instanceMatrix.count);
  for (let index = 0; index < drawn; index += 1) {
    const stage = stages[index];
    dummy.position.set(stage.x, 0.16, stage.z);
    dummy.rotation.set(0, stage.rotation, 0);
    dummy.scale.set(stage.width, 0.32, stage.depth);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }
  mesh.count = drawn;
  mesh.visible = drawn > 0;
  mesh.instanceMatrix.needsUpdate = true;
}
const SIGNATURE_SCALE: Record<FestivalSignature["kind"], [number, number, number, number]> = {
  "reunion-table": [1.8, 0.35, 1.0, 0.2],
  "door-god": [0.8, 1.25, 0.08, 0.75],
  "red-envelope": [0.42, 0.26, 0.1, 0.2],
  "riddle-card": [0.7, 0.5, 0.06, 2.2],
  "sky-lantern": [0.55, 0.8, 0.55, 3.1],
  "dragon-flag": [0.9, 1.5, 0.08, 1.0],
  zongzi: [0.36, 0.3, 0.36, 0.2],
  mooncake: [0.44, 0.18, 0.44, 0.2],
  chrysanthemum: [0.5, 0.55, 0.5, 0.3],
  kite: [0.7, 1.0, 0.06, 2.8],
  willow: [0.9, 1.2, 0.3, 0.6],
  "needle-basket": [0.4, 0.3, 0.4, 0.2],
  fruit: [0.36, 0.36, 0.36, 0.2],
  "river-lantern": [0.5, 0.3, 0.5, 0.3],
  "paper-boat": [0.5, 0.16, 0.9, 0.2],
  dogwood: [0.4, 0.6, 0.4, 0.3],
  dumpling: [0.36, 0.24, 0.36, 0.2],
};

function writeSignatures(mesh: THREE.InstancedMesh, anchors: readonly FestivalSignature[], dummy: THREE.Object3D): void {
  const color = new THREE.Color();
  const drawn = Math.min(anchors.length, mesh.instanceMatrix.count);
  for (let index = 0; index < drawn; index += 1) {
    const anchor = anchors[index];
    const [width, height, depth, y] = SIGNATURE_SCALE[anchor.kind];
    dummy.position.set(anchor.x, y, anchor.z);
    dummy.rotation.set(0, anchor.rotation, 0);
    dummy.scale.set(width, height, depth);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    mesh.setColorAt(index, color.set(signatureColor(anchor.kind)));
  }
  mesh.count = drawn;
  mesh.visible = drawn > 0;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
function writeBankStalls(
  counters: THREE.InstancedMesh,
  awnings: THREE.InstancedMesh,
  stalls: readonly FestivalBankStall[],
  dummy: THREE.Object3D,
): void {
  const drawn = Math.min(stalls.length, counters.instanceMatrix.count, awnings.instanceMatrix.count);
  for (let index = 0; index < drawn; index += 1) {
    const stall = stalls[index];
    dummy.position.set(stall.x, 0.46, stall.z);
    dummy.rotation.set(0, stall.rotation, 0);
    dummy.scale.set(2.4, 0.9, 0.8);
    dummy.updateMatrix();
    counters.setMatrixAt(index, dummy.matrix);
    dummy.position.set(stall.x, 2.18, stall.z);
    dummy.scale.set(2.8, 0.08, 1.9);
    dummy.updateMatrix();
    awnings.setMatrixAt(index, dummy.matrix);
  }
  counters.count = drawn;
  awnings.count = drawn;
  counters.visible = drawn > 0;
  awnings.visible = drawn > 0;
  counters.instanceMatrix.needsUpdate = true;
  awnings.instanceMatrix.needsUpdate = true;
}
