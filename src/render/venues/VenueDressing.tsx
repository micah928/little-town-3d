import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { TownWorld } from "../../world/types";
import type { PavementPatch, SurfacePreset, VenueLight, VenueDressingPlan } from "../../world/venues/venue-types";
import { venueDressingFor } from "../../world/venues/venue-plan-cache";
import { planWaterReflections } from "../../world/venues/water-reflections";
import { HistoricalPropRenderer } from "../historical-props/HistoricalPropRenderer";
import { BLOOM_LAYER } from "../postprocessing/bloom-layer";
import { solarState } from "../environment/sky/solar";
import { dayOfYear } from "../environment/sky/sky-direction";
import { useSimulationStore } from "../store/useSimulationStore";

/** Pavement tint per surface preset; kept muted so the ground never outshines the roofs. */
const SURFACE_TINT: Record<SurfacePreset, string> = {
  "stone-slab": "#8f8f86",
  "irregular-slab": "#857f74",
  "brick-paver": "#96755c",
  "courtyard-paver": "#a49a86",
  "plaza-pattern": "#8b8f86",
  "dock-deck": "#8a6b4a",
  "stone-step": "#9a978c",
  gutter: "#4b473c",
  "bare-earth": "#b6a888",
};

/** Above the road's sidewalk plane (y = 0.04) or every slab hides under it. */
const PAVEMENT_LIFT = 0.055;
const LAMP_GLOW = "#ffd79a";
/**
 * 灯泡本身不到 1.0，够不上泛光的 HDR 阈值；乘一个系数把它顶到 1 以上。
 * 只在很小的一枚球上有影响，主通道观感靠 A/B 图确认（见 docs/learning/lesson-01-notes.md）。
 */
const LAMP_HDR_GAIN = 1.7;
const LAMP_LIGHT = "#ffb765";

/**
 * One instanced slab per pavement patch. The boxes sit just above grade with a
 * polygon offset, because a decal that z-fights with the ground reads as dirt.
 */
function VenuePavement({ patches }: { patches: PavementPatch[] }) {
  const mesh = useMemo(() => {
    const geometry = new THREE.BoxGeometry(1, 0.04, 1);
    const material = new THREE.MeshStandardMaterial({
      roughness: 0.95,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const instanced = new THREE.InstancedMesh(geometry, material, Math.max(1, patches.length));
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    patches.forEach((patch, index) => {
      // Gutters sit a touch proud of the slabs; coplanar thin strips z-fight at
      // street distance and read as a seam rather than a drain.
      const lift = PAVEMENT_LIFT + (patch.preset === "gutter" ? 0.015 : 0) + index * 0.00005;
      dummy.position.set(patch.x, lift, patch.z);
      dummy.rotation.set(0, patch.rotation, 0);
      dummy.scale.set(patch.width, 1, patch.depth);
      dummy.updateMatrix();
      instanced.setMatrixAt(index, dummy.matrix);
      instanced.setColorAt(index, color.set(SURFACE_TINT[patch.preset]));
    });
    instanced.count = patches.length;
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    instanced.receiveShadow = true;
    instanced.frustumCulled = false;
    return instanced;
  }, [patches]);

  return <primitive object={mesh} />;
}

/** 椭圆形柔边：四边都归零，贴图落在水面上不会出现硬直的木板边。 */
function reflectionTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context) {
    const image = context.createImageData(32, 64);
    for (let y = 0; y < 64; y += 1) {
      for (let x = 0; x < 32; x += 1) {
        const nx = (x - 15.5) / 16;
        const ny = (y - 31.5) / 32;
        const falloff = Math.pow(Math.max(0, 1 - Math.hypot(nx, ny)), 2.2);
        const i = (y * 32 + x) * 4;
        image.data[i] = 255;
        image.data[i + 1] = 198;
        image.data[i + 2] = 132;
        image.data[i + 3] = Math.round(255 * falloff);
      }
    }
    context.putImageData(image, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Lamps on the bank leave a strip of light on the water. One instanced mesh of
 * flat additive planes, visible only at night: cheaper than a reflector pass and
 * it keeps the river material a single standard material.
 */
function VenueWaterReflections({ lights, river }: { lights: VenueLight[]; river: TownWorld["river"] }) {
  const plan = useMemo(() => planWaterReflections(lights, river), [lights, river]);
  const texture = useMemo(() => reflectionTexture(), []);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: texture,
        color: "#ffd9a0",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [texture]
  );
  const mesh = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const instanced = new THREE.InstancedMesh(geometry, material, Math.max(1, plan.length));
    const dummy = new THREE.Object3D();
    plan.forEach((strip, index) => {
      dummy.position.set(strip.x, 0.03, strip.z);
      dummy.rotation.set(0, strip.rotation, 0);
      dummy.scale.set(strip.width * 1.8, 1, strip.length * 1.8);
      dummy.updateMatrix();
      instanced.setMatrixAt(index, dummy.matrix);
    });
    instanced.count = plan.length;
    instanced.instanceMatrix.needsUpdate = true;
    instanced.renderOrder = 3;
    instanced.frustumCulled = false;
    instanced.visible = false;
    // 河面灯影是纯加法光带，进泛光层只是「多一条来源」，主通道照旧画。
    instanced.layers.enable(BLOOM_LAYER);
    return instanced;
  }, [plan, material]);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((state) => {
    const engine = useSimulationStore.getState().simulation?.engine;
    const time = engine?.clock.time;
    const night = time
      ? solarState(time.minuteOfDay, time.calendar ? dayOfYear(time.calendar.gregorian) : 1).nightFactor
      : 0;
    const lit = night > 0.08;
    mesh.visible = lit;
    material.opacity = lit ? 0.55 * night : 0;
    if (!lit) return;
    const t = state.clock.elapsedTime;
    plan.forEach((strip, index) => {
      const ripple = 0.94 + 0.06 * Math.sin(t * 1.15 + index * 1.7);
      dummy.position.set(strip.x, 0.03, strip.z);
      dummy.rotation.set(0, strip.rotation, 0);
      dummy.scale.set(strip.width * 1.25 * ripple, 1, strip.length * (1.04 - ripple * 0.04));
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <primitive object={mesh} />;
}

/**
 * Lanterns are emissive spheres that only light up at night, plus at most four
 * real point lights: the plan never asks the renderer for one light per lamp.
 */
function VenueNightLights({ lights }: { lights: VenueLight[] }) {
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color: new THREE.Color(LAMP_GLOW).multiplyScalar(LAMP_HDR_GAIN), transparent: true, opacity: 0 }),
    []
  );
  const glow = useMemo(() => {
    const geometry = new THREE.SphereGeometry(0.2, 8, 6);
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, lights.length));
    const dummy = new THREE.Object3D();
    lights.forEach((light, index) => {
      dummy.position.set(light.x, light.y, light.z);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.count = lights.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.layers.enable(BLOOM_LAYER);
    return mesh;
  }, [lights, material]);

  const anchors = useMemo(() => {
    if (lights.length <= 4) return lights;
    const step = Math.floor(lights.length / 4);
    return [lights[0], lights[step], lights[step * 2], lights[step * 3]];
  }, [lights]);

  const pointRefs = useRef<(THREE.PointLight | null)[]>([]);
  /** Lamps burn only at night; see the note in the frame loop about the shader rebuild. */
  const lampsOn = useRef<boolean | null>(null);
  /** Both light-count variants are compiled at start-up, so the first dusk is free. */
  const warmed = useRef(false);
  const { gl, scene, camera } = useThree();

  useFrame(() => {
    if (!warmed.current && pointRefs.current.length > 0) {
      // Swinging the lamps on compiles a variant of every lit material (29 to 51
      // programs). Paying that at the first dusk costs a visible hitch, so build
      // both variants up front: compile with the lamps on, then fall back to the
      // daylight state, whose variant is already cached. Nothing renders here.
      warmed.current = true;
      pointRefs.current.forEach((light) => { if (light) light.visible = true; });
      gl.compile(scene, camera);
      pointRefs.current.forEach((light) => { if (light) light.visible = false; });
      lampsOn.current = null;
    }
    const engine = useSimulationStore.getState().simulation?.engine;
    const time = engine?.clock.time;
    const night = time
      ? solarState(time.minuteOfDay, time.calendar ? dayOfYear(time.calendar.gregorian) : 1).nightFactor
      : 0;
    // A wet street throws the lamplight back: rain gets a little more of it.
    const wet = engine?.weather.stateAt(engine.clock.totalMinutes).type.includes("rain") ? 1.25 : 1;
    const lit = night > 0.06 && lights.length > 0;
    glow.visible = lit;
    material.opacity = lit ? 0.25 + 0.75 * night : 0;
    // Intensity zero is not free: three still evaluates every point light in every
    // lit fragment, which costs about 11 ms at 1080p. Swinging the lights' own
    // visibility is what actually removes them from the shader — and because that
    // changes the light count, each swing rebuilds the programs once (21 → 32).
    // A dead band keeps it to two rebuilds per day instead of a flicker at dusk.
    const wantLamps = night > (lampsOn.current === false ? 0.04 : 0.08) && lights.length > 0;
    if (wantLamps !== lampsOn.current) {
      lampsOn.current = wantLamps;
      pointRefs.current.forEach((light) => {
        if (light) light.visible = wantLamps;
      });
    }
    pointRefs.current.forEach((light) => {
      if (light) light.intensity = night * 16 * wet;
    });
  });

  return (
    <group>
      <primitive object={glow} />
      {anchors.map((light, index) => (
        <pointLight
          key={`${light.preset}-${index}`}
          ref={(node) => {
            pointRefs.current[index] = node;
          }}
          position={[light.x, light.y + 0.6, light.z]}
          color={LAMP_LIGHT}
          distance={26}
          decay={2}
          intensity={0}
        />
      ))}
    </group>
  );
}

export function VenueDressing({ world }: { world: TownWorld }) {
  const plan: VenueDressingPlan = useMemo(() => venueDressingFor(world), [world]);
  return (
    <group>
      <VenuePavement patches={plan.patches} />
      <HistoricalPropRenderer props={plan.props} />
      <VenueNightLights lights={plan.lights} />
      <VenueWaterReflections lights={plan.lights} river={world.river} />
    </group>
  );
}
