import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { applyShadowRange, SHADOW_RANGE, readShadowRange } from "./shadow-range";
import { useQualityTier } from "../quality-runtime";

const RANGE = typeof window === "undefined" ? 0 : readShadowRange(window.location.search);
const SCAN_FRAMES = 60;
/** Shadow range used by the low tier, metres. */
const LOW_RANGE = 150;

/** Patches shadow-receiving materials once and keeps the shared range current. */
export function ShadowRangeDriver() {
  const scene = useThree((state) => state.scene);
  const frame = useRef(0);
  const tier = useQualityTier();

  const scan = () => {
    scene.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.receiveShadow) return;
      const material = mesh.material;
      if (Array.isArray(material)) {
        for (const entry of material) applyShadowRange(entry);
        return;
      }
      applyShadowRange(material);
    });
  };

  useEffect(() => {
    scan();
    // Renderers mount in sibling commits, so keep looking for late batches.
    const timer = window.setTimeout(scan, 1500);
    return () => window.clearTimeout(timer);
  });

  useFrame(() => {
    frame.current += 1;
    if (frame.current % SCAN_FRAMES === 0) scan();
    // Low tier tightens the gate as well: it is a free cut on the same sampling cost.
    SHADOW_RANGE.value = tier === "low" && RANGE > 0 ? Math.min(RANGE, LOW_RANGE) : RANGE;
    if (RANGE > 0) (window as unknown as { __ltShadowRange?: typeof SHADOW_RANGE }).__ltShadowRange = SHADOW_RANGE;
  });

  return null;
}