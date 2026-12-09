import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CsmSun } from "./CsmSun";

/**
 * Seconds between shadow-map refreshes. Nothing that casts a shadow moves any
 * more (the dragon boats stopped casting in lesson 6), so this is only a safety
 * net for content that appears later: a market opening, a bridge being built.
 * Every refresh re-draws ~146 casters in a single frame and that frame is the
 * worst hitch in the profile, so the interval buys silence, not accuracy.
 */
const SHADOW_REFRESH_SECONDS = 20;
/**
 * A frozen map still fills its buffer from scratch on every refresh, so the cost
 * is the texel count. 1024 is 0.33 m per texel over the 340 m town: softer eaves,
 * but the spike drops with the square of the size.
 */
const SHADOW_MAP_SIZE = 1024;

/**
 * `?csm=1` swaps the single 340 m ortho shadow map for three cascades. CSM also
 * rewrites global shader chunks, so this is a per-load decision, not a live toggle.
 */
const USE_CSM =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("csm") === "1";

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
      light.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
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
      // frame time and the bulk of the 95th-percentile frame. Freeze it; the
      // only moving casters were the dragon boats, and they no longer cast.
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
      {shadows && USE_CSM ? <CsmSun intensity={sunIntensity} /> : <primitive object={sun} />}
      <primitive object={hemi} />
    </>
  );
}
