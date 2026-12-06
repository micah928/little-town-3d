import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { TownWorld } from "../../world/types";
import { useSimulationStore } from "../store/useSimulationStore";

/** Soft river mist cards: each turns with the camera, so no flat plane slices a roof. */
const PATCH_FRACTIONS = [0.06, 0.14, 0.23, 0.32, 0.41, 0.5, 0.59, 0.68, 0.77, 0.86, 0.93];
const FOG_PATCH_OPACITY = 0.45;
const FOG_TINTS = {
  morning: new THREE.Color("#b9c9c2"),
  rain: new THREE.Color("#aeb8b6"),
  day: new THREE.Color("#e6eee8"),
};

function softDiscTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const d = Math.hypot(dx, dy) * 2;
      const alpha = Math.max(0, 1 - d);
      const value = Math.round(Math.pow(alpha, 1.6) * 255);
      const i = (y * size + x) * 4;
      data[i] = 230;
      data[i + 1] = 238;
      data[i + 2] = 232;
      data[i + 3] = value;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.needsUpdate = true;
  return texture;
}

export function FogBanks({ world }: { world: TownWorld }) {
  const groupRef = useRef<THREE.Group | null>(null);
  const levelRef = useRef(0);
  const tintRef = useRef(new THREE.Color("#e6eee8"));
  const texture = useMemo(() => softDiscTexture(), []);
  const material = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: texture,
        color: "#e6eee8",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      }),
    [texture]
  );
  const patches = useMemo(() => {
    const river = world.river;
    if (!river || river.centerline.length < 2) return [];
    const points = river.centerline;
    return PATCH_FRACTIONS.map((fraction, index) => {
      const at = fraction * (points.length - 1);
      const i = Math.min(points.length - 2, Math.floor(at));
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz) || 1;
      const nx = -dz / length;
      const nz = dx / length;
      const side = index % 2 === 0 ? 1 : -1;
      const offset = river.width * (0.25 + (index % 3) * 0.16) * side;
      return {
        x: a.x + nx * offset,
        z: a.z + nz * offset,
        width: 22 + ((index * 5) % 4) * 4,
        height: 8 + ((index * 3) % 4) * 1.8,
        y: 2.2 + (index % 3) * 0.9,
        phase: index * 1.37,
      };
    });
  }, [world.river]);

  useFrame((state) => {
    const engine = useSimulationStore.getState().simulation?.engine;
    if (!engine) return;
    const weather = engine.weather.stateAt(engine.clock.totalMinutes).type;
    const minute = engine.clock.time.minuteOfDay;
    const morning = minute >= 4 * 60 && minute < 8 * 60;
    const rain = weather.includes("rain");
    const target = weather === "fog" ? (morning ? 1 : 0.8) : rain ? 0.28 : 0;
    levelRef.current += (target - levelRef.current) * 0.08;
    tintRef.current.lerp(morning ? FOG_TINTS.morning : rain ? FOG_TINTS.rain : FOG_TINTS.day, 0.04);
    material.color.copy(tintRef.current);
    material.opacity = levelRef.current * (morning ? 0.52 : rain ? 0.3 : FOG_PATCH_OPACITY);
    const group = groupRef.current;
    if (!group) return;
    const t = state.clock.elapsedTime;
    group.visible = levelRef.current > 0.01;
    group.children.forEach((child, index) => {
      const patch = patches[index];
      if (!patch) return;
      child.position.x = patch.x + Math.sin(t * 0.018 + patch.phase) * 4;
      child.position.z = patch.z + Math.cos(t * 0.014 + patch.phase) * 3;
      child.position.y = patch.y + Math.sin(t * 0.012 + patch.phase) * 0.5;
    });
  });

  if (patches.length === 0) return null;
  return (
    <group ref={groupRef} name="fog-banks" visible={false}>
      {patches.map((patch, index) => (
        <sprite
          key={index}
          material={material}
          position={[patch.x, patch.y, patch.z]}
          scale={[patch.width, patch.height, 1]}
        />
      ))}
    </group>
  );
}