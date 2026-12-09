import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { CSM } from "three/examples/jsm/csm/CSM.js";

/** Near 50 m / mid 150 m / far 400 m, the split the lesson asks for. */
const CASCADES = 3;
/**
 * 2048 keeps the near cascade near 4–7 cm per texel, which is what the lesson
 * asks for; 1024 gave 13 cm and was visibly softer than the map it replaced.
 */
const SHADOW_MAP_SIZE = 2048;
const MAX_FAR = 400;
/** Minimum gap between two depth passes while the camera keeps moving. */
const REFRESH_SECONDS = 0.25;
/** How often the scene is re-scanned for materials built after mount. */
const RESCAN_FRAMES = 60;

/** The old sun sat at (60, 90, 40); CSM wants the direction the light travels. */
const SUN_DIRECTION = new THREE.Vector3(-60, -90, -40).normalize();

type LitFlags = {
  isMeshLambertMaterial?: boolean;
  isMeshStandardMaterial?: boolean;
  isMeshPhysicalMaterial?: boolean;
  isMeshPhongMaterial?: boolean;
};

function isLitMaterial(material: THREE.Material): boolean {
  const m = material as THREE.Material & LitFlags;
  return Boolean(m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.isMeshPhongMaterial);
}

/**
 * Cascaded shadow maps in place of the single 340 m ortho map. Near geometry gets
 * ~4 cm texels instead of 33 cm, and the far edge of the town keeps a shadow
 * instead of losing it to the map border.
 */
export function CsmSun({ intensity }: { intensity: number }) {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);

  const csm = useMemo(
    () =>
      new CSM({
        maxFar: MAX_FAR,
        cascades: CASCADES,
        mode: "practical",
        parent: scene,
        shadowMapSize: SHADOW_MAP_SIZE,
        lightDirection: SUN_DIRECTION.clone(),
        camera,
        lightIntensity: intensity,
        lightNear: 1,
        lightFar: 500,
        lightMargin: 30,
      }),
    // `intensity` is applied below: rebuilding the CSM would rebuild every shader.
    [scene, camera]
  );

  useEffect(() => {
    for (const light of csm.lights) {
      light.castShadow = true;
      light.shadow.bias = -0.0012;
      light.shadow.normalBias = 0.05;
      light.shadow.autoUpdate = false;
      light.shadow.needsUpdate = true;
    }
    return () => csm.dispose();
  }, [csm]);

  useEffect(() => {
    for (const light of csm.lights) {
      light.intensity = intensity;
      light.shadow.needsUpdate = true;
    }
  }, [csm, intensity]);

  const patched = useRef(new WeakSet<THREE.Material>());
  const paint = useMemo(() => {
    const seen = patched.current;
    return (material: THREE.Material) => {
      if (seen.has(material) || !isLitMaterial(material)) return;
      // CSM replaces `onBeforeCompile`, and the wall patina and the river both
      // already own that hook: chain them instead of letting CSM win.
      const prior = material.onBeforeCompile;
      csm.setupMaterial(material);
      const csmHook = material.onBeforeCompile;
      material.onBeforeCompile = function (shader, renderer) {
        csmHook.call(this as THREE.Material, shader, renderer);
        prior?.call(this as THREE.Material, shader, renderer);
      };
      material.needsUpdate = true;
      seen.add(material);
    };
  }, [csm]);

  const scan = useMemo(
    () => () => {
      scene.traverse((node) => {
        const object = node as THREE.Object3D & { isMesh?: boolean; isPoints?: boolean; material?: THREE.Material | THREE.Material[] };
        if (!object.isMesh && !object.isPoints) return;
        const material = object.material;
        if (Array.isArray(material)) material.forEach(paint);
        else if (material) paint(material);
      });
    },
    [scene, paint]
  );

  useEffect(() => {
    scan();
  }, [scan]);

  /**
   * A frozen cascade map is only valid while the cascade lights stand still, and
   * `csm.update()` re-fits them to the camera every frame. So the map is frozen
   * between *camera moves*: a static camera costs nothing, a moving one pays a
   * throttled depth pass instead of one per frame.
   */
  const lastCamera = useRef(new THREE.Matrix4());
  const sinceRefresh = useRef(0);
  const pending = useRef(true);
  const nextCascade = useRef(0);
  const frame = useRef(0);
  useFrame((state, delta) => {
    csm.update();
    frame.current += 1;
    if (frame.current % RESCAN_FRAMES === 0) scan();

    if (!lastCamera.current.equals(state.camera.matrixWorld)) {
      lastCamera.current.copy(state.camera.matrixWorld);
      pending.current = true;
    }

    sinceRefresh.current += delta;
    // The first frames are the ones that still lack a valid map and compiled
    // shaders, so keep refreshing until things settle.
    // While settling, spend the first frames priming all three cascades.
    const settling = frame.current < 3 * csm.lights.length + 4;
    if (!pending.current && !settling) return;
    if (!settling && sinceRefresh.current < REFRESH_SECONDS) return;
    sinceRefresh.current = 0;
    // One cascade per tick, round-robin: three re-draws every light that asks in
    // the same frame, and three 2048 depth passes of 146 casters at once was a
    // 355 ms spike. Refreshing them one at a time spreads that over three frames.
    csm.lights[nextCascade.current % csm.lights.length].shadow.needsUpdate = true;
    nextCascade.current += 1;
    if (nextCascade.current % csm.lights.length !== 0) pending.current = true;
    else pending.current = false;
  });

  return null;
}