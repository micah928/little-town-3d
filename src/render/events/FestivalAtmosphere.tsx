import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useSimulationStore } from "../store/useSimulationStore";
import { dispatchFireworkCue } from "./firework-cue";
import { useTownStore } from "../store/useTownStore";
import { RIVER_WATER_Y } from "../town/river-ribbon";
import {
  planFestivalAtmosphere,
  pointOnPolyline,
  type FestivalAtmospherePlan,
  type FirecrackerSeed,
  type FireworkSeed,
  type RiverLanternSeed,
  type SkyLanternSeed,
} from "./festival-atmosphere-plan";

const REFRESH_SECONDS = 0.5;
const DOOR_PAPERS = 96;
const RIVER_LANTERNS = 120;
const SKY_LANTERNS = 24;
const FIREWORK_BURSTS = 12;
const FIREWORK_CYCLE = 19.2;
const FIREWORK_HEAD_PARTICLES = 128;
const FIREWORK_TAIL_PARTICLES = 64;
const FIREWORK_PARTICLES = FIREWORK_HEAD_PARTICLES + FIREWORK_TAIL_PARTICLES;
const FIREWORK_LAUNCH_TRAIL = 12;
const FIREWORK_REFLECTION = 24;
const FIRECRACKER_SPARKS = 60;
const CHRYSANTHEMUMS = 48;
const MOON_TABLES = 8;
const WILLOWS = 64;
const DOOR_COLORS = ["#b2392b", "#d1a34f", "#8d2e25"];
const WILLOW_COLORS = ["#7f9a56", "#8faa5f", "#6f8a4b"];

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(flat, false) ?? new THREE.BufferGeometry();
  const disposable = new Set<THREE.BufferGeometry>([...parts, ...flat]);
  for (const part of disposable) part.dispose();
  return merged;
}

function lotusGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.3, 0.16, 0.1, 10)];
  for (let index = 0; index < 8; index += 1) {
    const petal = new THREE.ConeGeometry(0.12, 0.3, 3, 1, true);
    petal.rotateX(Math.PI * 0.42);
    petal.translate(0, 0.08, 0.19);
    petal.rotateY((index * Math.PI) / 4);
    parts.push(petal);
  }
  return mergeParts(parts);
}

function chrysanthemumGeometry(): THREE.BufferGeometry {
  const pot = new THREE.CylinderGeometry(0.2, 0.14, 0.22, 6);
  pot.translate(0, 0.4, 0);
  const bloom = new THREE.IcosahedronGeometry(0.19, 0);
  bloom.translate(0, 0.78, 0);
  return mergeParts([pot, bloom]);
}

function tableSetGeometry(): THREE.BufferGeometry {
  const top = new THREE.BoxGeometry(1.05, 0.09, 0.66);
  top.translate(0, 0.67, 0);
  const parts = [top];
  for (let leg = 0; leg < 4; leg += 1) {
    const box = new THREE.BoxGeometry(0.07, 0.64, 0.07);
    box.translate(leg % 2 === 0 ? -0.42 : 0.42, 0.32, leg < 2 ? -0.24 : 0.24);
    parts.push(box);
  }
  return mergeParts(parts);
}
function willowGeometry(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.04, 0.07, 1.25, 5);
  trunk.translate(0, 0.62, 0);
  const parts: THREE.BufferGeometry[] = [trunk];
  for (let index = 0; index < 5; index += 1) {
    const crown = new THREE.IcosahedronGeometry(0.2, 0);
    crown.scale(0.85, 1.9, 0.85);
    const angle = (index / 5) * Math.PI * 2;
    crown.translate(Math.cos(angle) * 0.2, 1.0 + (index % 2) * 0.18, Math.sin(angle) * 0.2);
    parts.push(crown);
  }
  return mergeParts(parts);
}

const FLOWER_COLORS = ["#d5a534", "#c76f6f", "#e0c27a"];

function hash01(value: number): number {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function easeOutCubic(value: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, value)), 3);
}

/**
 * Everything that makes a festival night legible without a second festival system.
 * Positions come from the planner, which reads the active presentation profiles
 * and the real town; this component owns only instanced geometry and a few
 * point clouds. No per-lantern light, no per-particle mesh.
 */
export function FestivalAtmosphere() {
  const doorMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#ffffff", side: THREE.DoubleSide, toneMapped: true }),
    [],
  );
  const lotusMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#d77b6c",
        emissive: "#a63a28",
        emissiveIntensity: 0.85,
        roughness: 0.7,
        metalness: 0,
        flatShading: true,
        side: THREE.DoubleSide,
      }),
    [],
  );
  const skyLanternTexture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) {
      const halo = context.createRadialGradient(32, 34, 4, 32, 34, 31);
      halo.addColorStop(0, "rgba(255,226,164,0.85)");
      halo.addColorStop(0.45, "rgba(255,170,86,0.28)");
      halo.addColorStop(1, "rgba(255,140,60,0)");
      context.fillStyle = halo;
      context.fillRect(0, 0, 64, 64);
      context.fillStyle = "rgba(255,206,128,0.98)";
      context.fillRect(25, 21, 14, 22);
      context.strokeStyle = "rgba(255,238,194,0.9)";
      context.lineWidth = 1.5;
      context.strokeRect(25, 21, 14, 22);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  const skyMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: skyLanternTexture,
        color: "#ffd08a",
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    [skyLanternTexture],
  );
  const glowTexture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) {
      const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 32);
      gradient.addColorStop(0, "rgba(255,236,186,0.95)");
      gradient.addColorStop(0.28, "rgba(255,196,112,0.55)");
      gradient.addColorStop(1, "rgba(255,150,70,0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  const riverGlowMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: glowTexture,
        color: "#ffb066",
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    [glowTexture],
  );
  const flowerMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.78, metalness: 0, flatShading: true }),
    [],
  );
  const willowMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92, metalness: 0, flatShading: true }),
    [],
  );
  const tableMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#7d5b3c", roughness: 0.88, metalness: 0, flatShading: true }),
    [],
  );
  const sparkMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 0.24,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        sizeAttenuation: true,
      }),
    [],
  );
  const fireworkSprite = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const context = canvas.getContext("2d");
    if (context) {
      const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 16);
      gradient.addColorStop(0, "rgba(255,255,255,1)");
      gradient.addColorStop(0.22, "rgba(255,255,255,0.95)");
      gradient.addColorStop(0.55, "rgba(255,255,255,0.38)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 32, 32);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  const fireworkMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 1.0,
        map: fireworkSprite,
        alphaTest: 0.02,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        sizeAttenuation: true,
      }),
    [fireworkSprite],
  );
  const fireworkLaunchMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 0.55,
        map: fireworkSprite,
        alphaTest: 0.02,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        sizeAttenuation: true,
      }),
    [fireworkSprite],
  );
  const fireworkReflectionMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 1.35,
        map: fireworkSprite,
        alphaTest: 0.02,
        vertexColors: true,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        sizeAttenuation: true,
      }),
    [fireworkSprite],
  );
  const geometry = useMemo(
    () => ({
      door: new THREE.PlaneGeometry(0.34, 0.9),
      lotus: lotusGeometry(),
      sky: new THREE.PlaneGeometry(1, 1),
      glow: new THREE.PlaneGeometry(1, 1),
      flower: chrysanthemumGeometry(),
      willow: willowGeometry(),
      table: tableSetGeometry(),
    }),
    [],
  );
  const fireworkGeometry = useMemo(() => {
    const positions = new Float32Array(FIREWORK_BURSTS * FIREWORK_PARTICLES * 3);
    const colors = new Float32Array(FIREWORK_BURSTS * FIREWORK_PARTICLES * 3);
    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    buffer.setDrawRange(0, 0);
    return buffer;
  }, []);
  const fireworkLaunchGeometry = useMemo(() => {
    const positions = new Float32Array(FIREWORK_BURSTS * FIREWORK_LAUNCH_TRAIL * 3);
    const colors = new Float32Array(FIREWORK_BURSTS * FIREWORK_LAUNCH_TRAIL * 3);
    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    buffer.setDrawRange(0, 0);
    return buffer;
  }, []);
  const fireworkReflectionGeometry = useMemo(() => {
    const positions = new Float32Array(FIREWORK_BURSTS * FIREWORK_REFLECTION * 3);
    const colors = new Float32Array(FIREWORK_BURSTS * FIREWORK_REFLECTION * 3);
    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    buffer.setDrawRange(0, 0);
    return buffer;
  }, []);
  const sparkGeometry = useMemo(() => {
    const positions = new Float32Array(FIRECRACKER_SPARKS * 3);
    const colors = new Float32Array(FIRECRACKER_SPARKS * 3);
    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    buffer.setDrawRange(0, 0);
    return buffer;
  }, []);

  const doors = useRef<THREE.InstancedMesh>(null);
  const lotuses = useRef<THREE.InstancedMesh>(null);
  const riverGlows = useRef<THREE.InstancedMesh>(null);
  const skies = useRef<THREE.InstancedMesh>(null);
  const flowers = useRef<THREE.InstancedMesh>(null);
  const willows = useRef<THREE.InstancedMesh>(null);
  const tables = useRef<THREE.InstancedMesh>(null);
  const fireworkPoints = useRef<THREE.Points>(null);
  const fireworkLaunchPoints = useRef<THREE.Points>(null);
  const fireworkReflectionPoints = useRef<THREE.Points>(null);
  const sparkPoints = useRef<THREE.Points>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const cameraQuaternion = useRef(new THREE.Quaternion());
  const color = useMemo(() => new THREE.Color(), []);
  const elapsed = useRef(0);
  const refreshClock = useRef(0);
  const riverSeeds = useRef<readonly RiverLanternSeed[]>([]);
  const skySeeds = useRef<readonly SkyLanternSeed[]>([]);
  const fireworkSeeds = useRef<readonly FireworkSeed[]>([]);
  const firecrackerSeeds = useRef<readonly FirecrackerSeed[]>([]);
  const riverLength = useRef(0);
  const riverWidth = useRef(0);
  const riverPoints = useRef<readonly { x: number; z: number }[]>([]);
  const planRef = useRef<FestivalAtmospherePlan | null>(null);
  const planKey = useRef("");
  const cuePhases = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      doorMaterial.dispose();
      lotusMaterial.dispose();
      skyMaterial.dispose();
      riverGlowMaterial.dispose();
      skyLanternTexture.dispose();
      glowTexture.dispose();
      flowerMaterial.dispose();
      willowMaterial.dispose();
      tableMaterial.dispose();
      sparkMaterial.dispose();
      fireworkMaterial.dispose();
      fireworkLaunchMaterial.dispose();
      fireworkReflectionMaterial.dispose();
      fireworkSprite.dispose();
      for (const part of Object.values(geometry)) part.dispose();
      fireworkGeometry.dispose();
      fireworkLaunchGeometry.dispose();
      fireworkReflectionGeometry.dispose();
      sparkGeometry.dispose();
    };
  }, [
    doorMaterial,
    lotusMaterial,
    skyMaterial,
    riverGlowMaterial,
    skyLanternTexture,
    glowTexture,
    flowerMaterial,
    willowMaterial,
    tableMaterial,
    sparkMaterial,
    fireworkMaterial,
    fireworkLaunchMaterial,
    fireworkReflectionMaterial,
    fireworkSprite,
    geometry,
    fireworkGeometry,
    fireworkLaunchGeometry,
    fireworkReflectionGeometry,
    sparkGeometry,
  ]);

  useFrame((state, delta) => {
    const doorMesh = doors.current;
    const lotusMesh = lotuses.current;
    const riverGlowMesh = riverGlows.current;
    const skyMesh = skies.current;
    const flowerMesh = flowers.current;
    const willowMesh = willows.current;
    const tableMesh = tables.current;
    if (!doorMesh || !lotusMesh || !riverGlowMesh || !skyMesh || !flowerMesh || !willowMesh || !tableMesh) {
      return;
    }
    elapsed.current += delta;
    refreshClock.current += delta;
    cameraQuaternion.current.copy(state.camera.quaternion);
    if (refreshClock.current >= REFRESH_SECONDS) {
      refreshClock.current = 0;
      const simulation = useSimulationStore.getState().simulation;
      const snapshot = useSimulationStore.getState().snapshot;
      if (simulation && snapshot) {
        const totalMinutes = simulation.engine.clock.totalMinutes;
        const minuteOfDay = ((totalMinutes % 1440) + 1440) % 1440;
        const world = useTownStore.getState().world;
        const states = snapshot.festivalPresentation ?? [];
        const events = simulation.events.all();
        const key = [
          states.map((state) => `${state.festivalId}:${state.phase}`).join(","),
          events.map((event) => `${event.id}:${event.status}`).join(","),
          `${snapshot.weather?.type ?? ""}:${snapshot.weather?.windStrength ?? 0}:${snapshot.weather?.iceCoverage ?? 0}`,
          Math.floor(minuteOfDay),
        ].join("|");
        if (key !== planKey.current) {
          planKey.current = key;
          const plan = planFestivalAtmosphere({
          states,
          events,
          world,
          water: simulation.festivalWater?.points ?? null,
          minuteOfDay,
          weather: snapshot.weather ?? null,
          iceCoverage: snapshot.weather?.iceCoverage ?? 0,
        });
        planRef.current = plan;
        writeDoors(doorMesh, plan, dummy, color);
        writeFlowers(flowerMesh, plan, dummy, color);
        writeWillows(willowMesh, plan, dummy, color);
        writeTables(tableMesh, plan, dummy);
        riverSeeds.current = plan.riverLanterns;
        skySeeds.current = plan.skyLanterns;
        fireworkSeeds.current = plan.fireworks;
        firecrackerSeeds.current = plan.firecrackers;
        const points = world.river?.centerline ?? [];
          riverPoints.current = points;
          riverWidth.current = (world.river?.width ?? 0) * 0.5;
          riverLength.current = polylineLength(points);
        }
      }
    }

    updateRiver(lotusMesh, riverGlowMesh, riverSeeds.current, riverPoints.current, riverWidth.current, riverLength.current, elapsed.current, dummy, cameraQuaternion.current);
    updateSky(skyMesh, skySeeds.current, elapsed.current, dummy, cameraQuaternion.current);
    updateFireworks(fireworkPoints.current, fireworkGeometry, fireworkSeeds.current, elapsed.current, color);
    updateFireworkLaunch(fireworkLaunchPoints.current, fireworkLaunchGeometry, fireworkSeeds.current, elapsed.current, color);
    emitFireworkCues(fireworkSeeds.current, elapsed.current, cuePhases.current);
    updateFireworkReflection(fireworkReflectionPoints.current, fireworkReflectionGeometry, fireworkSeeds.current, elapsed.current, color);
    updateFirecrackers(sparkPoints.current, sparkGeometry, firecrackerSeeds.current, elapsed.current, color);
  });

  return (
    <group name="festival-atmosphere">
      <instancedMesh ref={doors} name="festival-door-papers" args={[geometry.door, doorMaterial, DOOR_PAPERS]} frustumCulled={false} />
      <instancedMesh ref={lotuses} name="festival-river-lanterns" args={[geometry.lotus, lotusMaterial, RIVER_LANTERNS]} frustumCulled={false} />
      <instancedMesh ref={riverGlows} name="festival-river-lantern-glows" args={[geometry.glow, riverGlowMaterial, RIVER_LANTERNS]} frustumCulled={false} renderOrder={3} />
      <instancedMesh ref={skies} name="festival-sky-lanterns" args={[geometry.sky, skyMaterial, SKY_LANTERNS]} frustumCulled={false} renderOrder={3} />
      <instancedMesh ref={flowers} name="festival-chrysanthemums" args={[geometry.flower, flowerMaterial, CHRYSANTHEMUMS]} frustumCulled={false} />
      <instancedMesh ref={willows} name="festival-willows" args={[geometry.willow, willowMaterial, WILLOWS]} frustumCulled={false} />
      <instancedMesh ref={tables} name="festival-moon-tables" args={[geometry.table, tableMaterial, MOON_TABLES]} frustumCulled={false} />
      <points ref={fireworkPoints} name="festival-fireworks" geometry={fireworkGeometry} material={fireworkMaterial} frustumCulled={false} />
      <points ref={fireworkLaunchPoints} name="festival-firework-launch" geometry={fireworkLaunchGeometry} material={fireworkLaunchMaterial} frustumCulled={false} />
      <points ref={fireworkReflectionPoints} name="festival-firework-reflection" geometry={fireworkReflectionGeometry} material={fireworkReflectionMaterial} frustumCulled={false} renderOrder={3} />
      <points ref={sparkPoints} name="festival-firecrackers" geometry={sparkGeometry} material={sparkMaterial} frustumCulled={false} />
    </group>
  );
}

function polylineLength(points: readonly { x: number; z: number }[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += Math.hypot(points[index].x - points[index - 1].x, points[index].z - points[index - 1].z);
  }
  return total;
}

function writeDoors(mesh: THREE.InstancedMesh, plan: FestivalAtmospherePlan, dummy: THREE.Object3D, color: THREE.Color): void {
  const count = Math.min(plan.doorPapers.length, DOOR_PAPERS);
  for (let index = 0; index < count; index += 1) {
    const pose = plan.doorPapers[index];
    dummy.position.set(pose.x, 1.42, pose.z);
    dummy.rotation.set(0, pose.rotation, 0);
    dummy.scale.set(pose.scale, pose.scale, pose.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    mesh.setColorAt(index, color.set(DOOR_COLORS[pose.variant]));
  }
  mesh.count = count;
  mesh.visible = count > 0;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

function writeFlowers(
  flowers: THREE.InstancedMesh,
  plan: FestivalAtmospherePlan,
  dummy: THREE.Object3D,
  color: THREE.Color,
): void {
  const count = Math.min(plan.chrysanthemums.length, CHRYSANTHEMUMS);
  for (let index = 0; index < count; index += 1) {
    const pose = plan.chrysanthemums[index];
    dummy.position.set(pose.x, 0, pose.z);
    dummy.rotation.set(0, pose.rotation, 0);
    dummy.scale.set(pose.scale, pose.scale, pose.scale);
    dummy.updateMatrix();
    flowers.setMatrixAt(index, dummy.matrix);
    flowers.setColorAt(index, color.set(FLOWER_COLORS[pose.variant]));
  }
  flowers.count = count;
  flowers.visible = count > 0;
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
}

function writeWillows(
  willows: THREE.InstancedMesh,
  plan: FestivalAtmospherePlan,
  dummy: THREE.Object3D,
  color: THREE.Color,
): void {
  const count = Math.min(plan.willows.length, WILLOWS);
  for (let index = 0; index < count; index += 1) {
    const pose = plan.willows[index];
    dummy.position.set(pose.x, 0, pose.z);
    dummy.rotation.set(0, pose.rotation, 0);
    dummy.scale.set(pose.scale, pose.scale, pose.scale);
    dummy.updateMatrix();
    willows.setMatrixAt(index, dummy.matrix);
    willows.setColorAt(index, color.set(WILLOW_COLORS[pose.variant]));
  }
  willows.count = count;
  willows.visible = count > 0;
  willows.instanceMatrix.needsUpdate = true;
  if (willows.instanceColor) willows.instanceColor.needsUpdate = true;
}

function writeTables(tables: THREE.InstancedMesh, plan: FestivalAtmospherePlan, dummy: THREE.Object3D): void {
  const count = Math.min(plan.moonTables.length, MOON_TABLES);
  for (let index = 0; index < count; index += 1) {
    const pose = plan.moonTables[index];
    dummy.position.set(pose.x, 0, pose.z);
    dummy.rotation.set(0, pose.rotation, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tables.setMatrixAt(index, dummy.matrix);
  }
  tables.count = count;
  tables.visible = count > 0;
  tables.instanceMatrix.needsUpdate = true;
}

function updateRiver(
  lotus: THREE.InstancedMesh,
  glow: THREE.InstancedMesh,
  seeds: readonly RiverLanternSeed[],
  points: readonly { x: number; z: number }[],
  halfWidth: number,
  length: number,
  seconds: number,
  dummy: THREE.Object3D,
  cameraQuaternion: THREE.Quaternion,
): void {
  const count = Math.min(seeds.length, RIVER_LANTERNS);
  if (count === 0 || points.length < 2 || length < 0.01) {
    lotus.count = 0;
    glow.count = 0;
    lotus.visible = false;
    glow.visible = false;
    return;
  }
  for (let index = 0; index < count; index += 1) {
    const seed = seeds[index];
    const drift = (seed.drift / 60) * seconds / length;
    const point = pointOnPolyline(points, seed.t + drift);
    if (!point) continue;
    const lateral = seed.lateral * halfWidth;
    const x = point.x + Math.cos(point.heading) * lateral;
    const z = point.z - Math.sin(point.heading) * lateral;
    const bob = Math.sin(seconds * 1.4 + seed.phase) * 0.025;
    dummy.position.set(x, RIVER_WATER_Y + 0.07 + bob, z);
    dummy.rotation.set(0, point.heading, 0);
    dummy.scale.set(seed.scale, seed.scale, seed.scale);
    dummy.updateMatrix();
    lotus.setMatrixAt(index, dummy.matrix);
    dummy.position.set(x, RIVER_WATER_Y + 0.24 + bob, z);
    dummy.quaternion.copy(cameraQuaternion);
    dummy.scale.setScalar(seed.scale * 1.05);
    dummy.updateMatrix();
    glow.setMatrixAt(index, dummy.matrix);
  }
  lotus.count = count;
  glow.count = count;
  lotus.visible = true;
  glow.visible = true;
  lotus.instanceMatrix.needsUpdate = true;
  glow.instanceMatrix.needsUpdate = true;
}

function updateSky(
  body: THREE.InstancedMesh,
  seeds: readonly SkyLanternSeed[],
  seconds: number,
  dummy: THREE.Object3D,
  cameraQuaternion: THREE.Quaternion,
): void {
  const count = Math.min(seeds.length, SKY_LANTERNS);
  if (count === 0) {
    body.count = 0;
    body.visible = false;
    return;
  }
  for (let index = 0; index < count; index += 1) {
    const seed = seeds[index];
    const cycle = 54;
    const age = ((seconds + seed.delay * 4.2) % cycle) / cycle;
    const rise = age * 52 * (seed.rise / 0.48);
    const fade = 1 - THREE.MathUtils.smoothstep(age, 0.82, 1);
    const x = seed.x + seed.driftX * age * 34;
    const z = seed.z + seed.driftZ * age * 34;
    const scale = seed.scale * Math.max(0.001, fade) * 2.1;
    dummy.position.set(x, seed.baseY + rise, z);
    dummy.quaternion.copy(cameraQuaternion);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    body.setMatrixAt(index, dummy.matrix);
  }
  body.count = count;
  body.visible = true;
  body.instanceMatrix.needsUpdate = true;
}

function fireworkDirection(shape: FireworkSeed["shape"], burst: number, particle: number): { x: number; y: number; z: number } {
  const u = hash01(burst * 97 + particle * 3.1);
  const v = hash01(burst * 41 + particle * 7.7);
  const theta = u * Math.PI * 2;
  const phi = Math.acos(2 * v - 1);
  const sinPhi = Math.sin(phi);
  if (shape === "ring") {
    return { x: Math.cos(theta), y: (v - 0.5) * 0.16, z: Math.sin(theta) };
  }
  if (shape === "willow") {
    // A soft crown that hangs: the downward shell is what makes the trails weep.
    return {
      x: Math.sin(phi) * Math.cos(theta) * 0.72,
      y: -0.35 - Math.abs(Math.cos(phi)) * 0.9,
      z: Math.sin(phi) * Math.sin(theta) * 0.72,
    };
  }
  if (shape === "stars") {
    return { x: (u - 0.5) * 2.2, y: (v - 0.5) * 1.9, z: (hash01(burst * 13 + particle * 5.7) - 0.5) * 2.2 };
  }
  if (shape === "double" && particle >= FIREWORK_HEAD_PARTICLES / 2) {
    return {
      x: Math.sin(phi) * Math.cos(theta),
      y: Math.cos(phi),
      z: Math.sin(phi) * Math.sin(theta),
    };
  }
  return { x: sinPhi * Math.cos(theta), y: Math.cos(phi), z: sinPhi * Math.sin(theta) };
}

const FIREWORK_COLORS: Record<FireworkSeed["shape"], readonly string[]> = {
  peony: ["#ffb35c", "#ff6f3c", "#ffd27a"],
  chrysanthemum: ["#ff9a2e", "#ffc85a", "#ff7a35"],
  willow: ["#bfe3a0", "#a9c8ff", "#e8cc8a"],
  ring: ["#7fc8ff", "#ffb56b", "#b79cff"],
  double: ["#ff85b3", "#ffc46b", "#9fb9ff"],
  stars: ["#cfe0ff", "#ffd98a", "#93aaff"],
};

function fireworkColor(seed: FireworkSeed, color: THREE.Color): void {
  const palette = FIREWORK_COLORS[seed.shape];
  color.set(palette[seed.variant % palette.length]);
}

/** Audio follows the pixels: the launch and burst cues are read off the same phase the shader draws. */
function emitFireworkCues(seeds: readonly FireworkSeed[], seconds: number, previous: number[]): void {
  for (let index = 0; index < seeds.length; index += 1) {
    const seed = seeds[index];
    const phase = (((seconds + seed.delay) % FIREWORK_CYCLE) + FIREWORK_CYCLE) % FIREWORK_CYCLE;
    const before = previous[index];
    previous[index] = phase;
    if (before === undefined) continue;
    if (before < FIREWORK_CYCLE - 1.6 && phase >= FIREWORK_CYCLE - 1.6) dispatchFireworkCue("launch", [seed.x, 2.4, seed.z]);
    if (phase < before) dispatchFireworkCue("burst", [seed.x, seed.y, seed.z]);
  }
}

function updateFireworks(
  points: THREE.Points | null,
  geometry: THREE.BufferGeometry,
  seeds: readonly FireworkSeed[],
  seconds: number,
  color: THREE.Color,
): void {
  if (!points) return;
  const count = Math.min(seeds.length, FIREWORK_BURSTS);
  points.visible = count > 0;
  if (count === 0) return;
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const colors = geometry.getAttribute("color") as THREE.BufferAttribute;
  const pos = position.array as Float32Array;
  const rgb = colors.array as Float32Array;
  for (let burst = 0; burst < count; burst += 1) {
    const seed = seeds[burst];
    const cycle = FIREWORK_CYCLE;
    const phase = (((seconds + seed.delay) % cycle) + cycle) % cycle;
    const age = phase / 3;
    const visible = age <= 1;
    fireworkColor(seed, color);
    for (let particle = 0; particle < FIREWORK_PARTICLES; particle += 1) {
      const offset = (burst * FIREWORK_PARTICLES + particle) * 3;
      const headParticle = particle < FIREWORK_HEAD_PARTICLES ? particle : particle - FIREWORK_HEAD_PARTICLES;
      const dir = fireworkDirection(seed.shape, burst, headParticle);
      const tail = particle >= FIREWORK_HEAD_PARTICLES;
      const shell = seed.shape === "double" && headParticle >= FIREWORK_HEAD_PARTICLES / 2;
      const innerAge = shell ? Math.max(0, (age - 0.34) / 0.66) : age;
      const localAge = Math.max(0, innerAge - (tail ? 0.055 : 0));
      const radius = seed.radius * (shell ? 0.55 : 1) * easeOutCubic(localAge) * (tail ? 0.78 : 1);
      const gravity = seed.shape === "willow" ? 9.4 : seed.shape === "stars" ? 4.2 : 7;
      const ember = localAge > 0.82;
      const brightness = visible && !(shell && age < 0.34)
        ? Math.max(0, (1 - localAge * 0.86) * (tail ? 0.42 : 1.2))
        : 0;
      pos[offset] = visible ? seed.x + dir.x * radius : -10000;
      pos[offset + 1] = visible ? seed.y + dir.y * radius - localAge * localAge * gravity : -10000;
      pos[offset + 2] = visible ? seed.z + dir.z * radius : -10000;
      if (ember) color.set("#ffc46b");
      else fireworkColor(seed, color);
      rgb[offset] = color.r * brightness;
      rgb[offset + 1] = color.g * brightness;
      rgb[offset + 2] = color.b * brightness;
    }
  }
  geometry.setDrawRange(0, count * FIREWORK_PARTICLES);
  position.needsUpdate = true;
  colors.needsUpdate = true;
}

function updateFireworkLaunch(
  points: THREE.Points | null,
  geometry: THREE.BufferGeometry,
  seeds: readonly FireworkSeed[],
  seconds: number,
  color: THREE.Color,
): void {
  if (!points) return;
  const count = Math.min(seeds.length, FIREWORK_BURSTS);
  points.visible = count > 0;
  if (count === 0) return;
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const colors = geometry.getAttribute("color") as THREE.BufferAttribute;
  const pos = position.array as Float32Array;
  const rgb = colors.array as Float32Array;
  for (let burst = 0; burst < count; burst += 1) {
    const seed = seeds[burst];
    const phase = (((seconds + seed.delay) % FIREWORK_CYCLE) + FIREWORK_CYCLE) % FIREWORK_CYCLE;
    const progress = (phase - (FIREWORK_CYCLE - 1.6)) / 1.6;
    const visible = progress >= 0 && progress <= 1;
    for (let particle = 0; particle < FIREWORK_LAUNCH_TRAIL; particle += 1) {
      const offset = (burst * FIREWORK_LAUNCH_TRAIL + particle) * 3;
      const along = Math.max(0, Math.min(1, progress - particle * 0.012));
      const y = 2 + (seed.y - 2) * along;
      const x = seed.x + (hash01(burst * 11 + particle * 3.7) - 0.5) * 0.34;
      const z = seed.z + (hash01(burst * 17 + particle * 5.3) - 0.5) * 0.34;
      const brightness = visible ? (1 - along) * 0.85 : 0;
      pos[offset] = visible ? x : -10000;
      pos[offset + 1] = visible ? y : -10000;
      pos[offset + 2] = visible ? z : -10000;
      color.set(particle % 3 === 0 ? "#fff0c0" : "#ffb45e");
      rgb[offset] = color.r * brightness;
      rgb[offset + 1] = color.g * brightness;
      rgb[offset + 2] = color.b * brightness;
    }
  }
  geometry.setDrawRange(0, count * FIREWORK_LAUNCH_TRAIL);
  position.needsUpdate = true;
  colors.needsUpdate = true;
}

function updateFireworkReflection(
  points: THREE.Points | null,
  geometry: THREE.BufferGeometry,
  seeds: readonly FireworkSeed[],
  seconds: number,
  color: THREE.Color,
): void {
  if (!points) return;
  const count = Math.min(seeds.length, FIREWORK_BURSTS);
  points.visible = count > 0;
  if (count === 0) return;
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const colors = geometry.getAttribute("color") as THREE.BufferAttribute;
  const pos = position.array as Float32Array;
  const rgb = colors.array as Float32Array;
  for (let burst = 0; burst < count; burst += 1) {
    const seed = seeds[burst];
    const phase = (((seconds + seed.delay) % FIREWORK_CYCLE) + FIREWORK_CYCLE) % FIREWORK_CYCLE;
    const age = phase / 3;
    const visible = age <= 1;
    fireworkColor(seed, color);
    const baseX = seed.reflectionX ?? seed.x;
    const baseZ = seed.reflectionZ ?? seed.z;
    for (let particle = 0; particle < FIREWORK_REFLECTION; particle += 1) {
      const offset = (burst * FIREWORK_REFLECTION + particle) * 3;
      const angle = (particle / FIREWORK_REFLECTION) * Math.PI * 2;
      const ripple = Math.sin(seconds * 2.7 + particle * 1.9) * 1.0;
      const radius = 3.2 + (particle % 8) * 1.5;
      const brightness = visible ? Math.max(0, (1 - age) * (0.62 + 0.3 * Math.sin(seconds * 4 + particle))) : 0;
      pos[offset] = visible ? baseX + Math.cos(angle) * radius + ripple : -10000;
      pos[offset + 1] = visible ? RIVER_WATER_Y + 0.09 : -10000;
      pos[offset + 2] = visible ? baseZ + Math.sin(angle) * radius * 0.58 : -10000;
      rgb[offset] = color.r * brightness;
      rgb[offset + 1] = color.g * brightness;
      rgb[offset + 2] = color.b * brightness;
    }
  }
  geometry.setDrawRange(0, count * FIREWORK_REFLECTION);
  position.needsUpdate = true;
  colors.needsUpdate = true;
}

function updateFirecrackers(
  points: THREE.Points | null,
  geometry: THREE.BufferGeometry,
  seeds: readonly FirecrackerSeed[],
  seconds: number,
  color: THREE.Color,
): void {
  if (!points) return;
  const count = Math.min(seeds.length, FIRECRACKER_SPARKS);
  points.visible = count > 0;
  if (count === 0) return;
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const colors = geometry.getAttribute("color") as THREE.BufferAttribute;
  const pos = position.array as Float32Array;
  const rgb = colors.array as Float32Array;
  for (let index = 0; index < count; index += 1) {
    const seed = seeds[index];
    const age = ((seconds + seed.delay) % 3.2) / 3.2;
    const visible = age < 0.55;
    const theta = hash01(index * 4.3) * Math.PI * 2;
    const radius = 0.4 + hash01(index * 8.7) * 1.8 * age;
    const brightness = visible ? (1 - age / 0.55) * 0.9 : 0;
    color.set(seed.variant === 0 ? "#ffd08a" : seed.variant === 1 ? "#ff9a5a" : "#ffe6b8");
    const offset = index * 3;
    pos[offset] = visible ? seed.x + Math.cos(theta) * radius : -10000;
    pos[offset + 1] = visible ? 0.24 + age * 2.2 : -10000;
    pos[offset + 2] = visible ? seed.z + Math.sin(theta) * radius : -10000;
    rgb[offset] = color.r * brightness;
    rgb[offset + 1] = color.g * brightness;
    rgb[offset + 2] = color.b * brightness;
  }
  geometry.setDrawRange(0, count);
  position.needsUpdate = true;
  colors.needsUpdate = true;
}