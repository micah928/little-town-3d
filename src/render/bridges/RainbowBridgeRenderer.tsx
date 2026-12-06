import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { Bridge } from "../../world/types";
import { NORTHERN_SONG_MATERIALS } from "../../data/styles/northern-song/material-config";
import { useSimulationStore } from "../store/useSimulationStore";
import { buildBridgeBatches, type BridgeBatches } from "./bridge-geometry";

/**
 * 编木拱桥 (woven-timber arch bridge): the geometry is derived entirely from the
 * Bridge parameters, so a wider river produces a longer, taller bridge instead
 * of a scaled-up prefab.
 */
export function RainbowBridgeRenderer({ bridges }: { bridges: Bridge[] }) {
  const geometries = useMemo(() => buildBridgeBatches(bridges), [bridges]);
  const snowMaterial = useMemo(
    () =>
      new THREE.MeshLambertMaterial({
        color: "#eef2ee",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    []
  );
  const snowRef = useRef<THREE.Mesh | null>(null);
  const snowLevel = useRef(0);
  useEffect(() => () => snowMaterial.dispose(), [snowMaterial]);
  useFrame(() => {
    const engine = useSimulationStore.getState().simulation?.engine;
    const target = engine
      ? engine.weather.climateFor(engine.clock.totalMinutes).surfaces?.bridge.coverage ?? 0
      : 0;
    snowLevel.current += (target - snowLevel.current) * 0.08;
    snowMaterial.opacity = snowLevel.current * 0.72;
    const mesh = snowRef.current;
    if (mesh) mesh.visible = snowLevel.current > 0.01;
  });
  const materials = useMemo(
    () => ({
      plank: new THREE.MeshStandardMaterial({ color: NORTHERN_SONG_MATERIALS.deckPlank, roughness: 0.9 }),
      timber: new THREE.MeshStandardMaterial({ color: NORTHERN_SONG_MATERIALS.timberDark, roughness: 0.85 }),
      lamp: new THREE.MeshStandardMaterial({
        color: NORTHERN_SONG_MATERIALS.lanternGlow,
        emissive: new THREE.Color(NORTHERN_SONG_MATERIALS.lanternGlow),
        emissiveIntensity: 0.55,
        roughness: 0.55,
      }),
      arch: new THREE.MeshStandardMaterial({
        color: NORTHERN_SONG_MATERIALS.timberWarm,
        roughness: 0.82,
        emissive: new THREE.Color(NORTHERN_SONG_MATERIALS.timberWarm).multiplyScalar(0.16),
      }),
      stone: new THREE.MeshStandardMaterial({ color: NORTHERN_SONG_MATERIALS.stoneBank, roughness: 0.95 }),
    }),
    []
  );

  return (
    <group>
      {(Object.keys(geometries) as Array<keyof BridgeBatches>).map((key) => {
        const geometry = geometries[key];
        if (!geometry) return null;
        return <mesh key={key} geometry={geometry} material={materials[key]} castShadow receiveShadow />;
      })}
      {geometries.plank ? (
        <mesh
          ref={snowRef}
          geometry={geometries.plank}
          material={snowMaterial}
          position={[0, 0.05, 0]}
          renderOrder={2}
          visible={false}
          receiveShadow
        />
      ) : null}
    </group>
  );
}
