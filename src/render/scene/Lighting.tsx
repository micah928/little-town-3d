import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

/** Seconds between shadow-map refreshes. The city is static, so this is only a safety net. */
const SHADOW_REFRESH_SECONDS = 1;

/**
 * Sun + hemisphere fill. The historical scene turns shadows on because Song
 * timber buildings read through their eaves; the modern scene keeps them off
 * for the calm flat look it was accepted with.
 */
export function Lighting({
  shadows = false,
  bounds = 160,
  sunIntensity = 2.4,
  skyColor = "#cfe6ff",
  groundColor = "#e8e0d0",
  fillIntensity = 1.2,
}: {
  shadows?: boolean;
  bounds?: number;
  sunIntensity?: number;
  skyColor?: string;
  groundColor?: string;
  fillIntensity?: number;
}) {
  const sun = useMemo(() => {
    const light = new THREE.DirectionalLight("#fff5e6", sunIntensity);
    light.position.set(60, 90, 40);
    light.castShadow = shadows;
    if (shadows) {
      light.shadow.mapSize.set(2048, 2048);
      const cam = light.shadow.camera as THREE.OrthographicCamera;
      cam.left = -bounds;
      cam.right = bounds;
      cam.top = bounds;
      cam.bottom = -bounds;
      cam.near = 1;
      cam.far = 400;
      cam.updateProjectionMatrix();
      light.shadow.bias = -0.0012;
      light.shadow.normalBias = 0.05;
      // The sun sits at a fixed position and `WeatherRig` only retints it, so a
      // depth pass every frame re-draws an identical map: 146 casters, ~6 ms of
      // frame time and the bulk of the 95th-percentile frame. Freeze it and
      // refresh at 1 Hz, which is enough for dragon boats, a market that opens
      // and a regenerated town.
      light.shadow.autoUpdate = false;
      light.shadow.needsUpdate = true;
    }
    return light;
  }, [shadows, bounds, sunIntensity]);

  const hemi = useMemo(
    () => new THREE.HemisphereLight(skyColor, groundColor, fillIntensity),
    [skyColor, groundColor, fillIntensity]
  );

  const sinceRefresh = useRef(SHADOW_REFRESH_SECONDS);
  useFrame((_state, delta) => {
    if (!shadows) return;
    sinceRefresh.current += delta;
    if (sinceRefresh.current < SHADOW_REFRESH_SECONDS) return;
    sinceRefresh.current = 0;
    sun.shadow.needsUpdate = true;
  });

  return (
    <>
      <primitive object={sun} />
      <primitive object={hemi} />
    </>
  );
}
