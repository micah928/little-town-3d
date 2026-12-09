import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { TownWorld } from "../../world/types";
import { buildBridgeBatches, type BridgeBatches } from "../bridges/bridge-geometry";
import { useSimulationStore } from "../store/useSimulationStore";
import { isNightMinute, planNightSample, type NightSurfacePlan } from "./night-sample-plan";
import { solarState } from "../environment/sky/solar";
import { dayOfYear } from "../environment/sky/sky-direction";
import { MODULE_ADDITIVE_GAIN } from "../postprocessing/post-settings";

const SURFACE_COLOR = "#ffffff";

/**
 * Everything in this file is additive night light. Under the composer that light
 * lands in a linear HDR buffer instead of the sRGB framebuffer, so the authored
 * opacities read roughly 1.5x stronger — enough to wash walls and roofs out.
 * MODULE_ADDITIVE_GAIN scales back only on the composer path; ?post=0 is untouched.
 */
const COMPOSITE_GAIN = MODULE_ADDITIVE_GAIN;

function makeSurfaceMaterial(opacity: number, vertexColors = true): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: SURFACE_COLOR,
    vertexColors,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

function toGeometry(plan: NightSurfacePlan): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(plan.positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(plan.colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

const BRIDGE_STYLE: Record<keyof BridgeBatches, { color: string; opacity: number }> = {
  plank: { color: "#d08a43", opacity: 0.28 },
  timber: { color: "#ffb45e", opacity: 0.42 },
  lamp: { color: "#ffd38a", opacity: 0.95 },
  arch: { color: "#ff9e3d", opacity: 0.38 },
  stone: { color: "#9b7448", opacity: 0.16 },
};

/**
 * River night layer: actual wall planes, real parametric roof shells, per-storey
 * windows, the pagoda layer stack and the three existing bridge batches, all
 * merged into a few additive draw calls. No real lights are added, so the
 * forward renderer keeps the same light count and the daytime is untouched.
 */
export function NightRiverSample({ world }: { world: TownWorld }) {
  const plan = useMemo(() => planNightSample(world), [world]);
  const bridgeBatches = useMemo(() => buildBridgeBatches(world.bridges ?? []), [world]);
  const minuteOfDay = useSimulationStore((state) => state.snapshot?.time?.minuteOfDay ?? 600);
  const calendar = useSimulationStore((state) => state.snapshot?.calendar);
  const moonPhase = useSimulationStore((state) => state.snapshot?.almanac?.moon?.phase);
  const nightFactor = useMemo(() => {
    if (!calendar) return isNightMinute(minuteOfDay) ? 1 : 0;
    return solarState(minuteOfDay, dayOfYear(calendar.date.gregorian), moonPhase).nightFactor;
  }, [calendar, minuteOfDay, moonPhase]);
  const night = nightFactor > 0.03;
  // Lamps come on before the sky is fully dark; at 18:00 the solar term still
  // reads as dusk, so the riverfront must not wait for nightFactor to reach 1.
  const lampFactor = useMemo(() => {
    if (nightFactor <= 0) return 0;
    return Math.min(1, nightFactor * 1.9 + (minuteOfDay >= 17 * 60 ? 0.08 : 0));
  }, [minuteOfDay, nightFactor]);

  const surfacesGeometry = useMemo(() => toGeometry(plan.surfaces), [plan]);
  const windowsGeometry = useMemo(() => toGeometry(plan.windows), [plan]);
  const pagodaGeometry = useMemo(() => toGeometry(plan.pagoda), [plan]);
  const surfaceMaterial = useMemo(() => makeSurfaceMaterial(0), []);
  const windowMaterial = useMemo(() => makeSurfaceMaterial(0), []);
  const pagodaMaterial = useMemo(() => makeSurfaceMaterial(0), []);
  const bridgeMaterials = useMemo(() => {
    const result = {} as Record<keyof BridgeBatches, THREE.MeshBasicMaterial>;
    for (const key of Object.keys(BRIDGE_STYLE) as Array<keyof BridgeBatches>) {
      const style = BRIDGE_STYLE[key];
      result[key] = makeSurfaceMaterial(0, false);
      result[key].color.set(style.color);
    }
    return result;
  }, []);

  useEffect(() => {
    surfaceMaterial.opacity = lampFactor * 0.46 * COMPOSITE_GAIN;
    windowMaterial.opacity = lampFactor * 0.98 * COMPOSITE_GAIN;
    pagodaMaterial.opacity = lampFactor * 0.58 * COMPOSITE_GAIN;
    for (const key of Object.keys(BRIDGE_STYLE) as Array<keyof BridgeBatches>) {
      bridgeMaterials[key].opacity = lampFactor * BRIDGE_STYLE[key].opacity * COMPOSITE_GAIN;
    }
  }, [bridgeMaterials, lampFactor, pagodaMaterial, surfaceMaterial, windowMaterial]);

  useEffect(() => {
    (window as typeof window & { __ltNightDebug?: unknown }).__ltNightDebug = {
      mode: "river-lighting",
      night,
      minuteOfDay,
      nightFactor,
      lampFactor,
      buildings: plan.buildings,
      surfaceTriangles: plan.surfaces.positions.length / 9,
      windowTriangles: plan.windows.positions.length / 9,
      pagodaTriangles: plan.pagoda.positions.length / 9,
      pagodaTiers: plan.pagodaAnchor?.tiers ?? 0,
      pagodaAnchor: plan.pagodaAnchor,
      bridges: plan.bridgeIds,
      spots: plan.spots.map((spot) => ({ id: spot.id, intensity: night ? spot.intensity : 0 })),
      spotLights: 0,
      opacity: { surfaces: surfaceMaterial.opacity, windows: windowMaterial.opacity, pagoda: pagodaMaterial.opacity },
    };
    return () => {
      delete (window as typeof window & { __ltNightDebug?: unknown }).__ltNightDebug;
    };
  }, [lampFactor, minuteOfDay, night, nightFactor, pagodaMaterial.opacity, plan, surfaceMaterial.opacity, windowMaterial.opacity]);

  useEffect(
    () => () => {
      surfacesGeometry.dispose();
      windowsGeometry.dispose();
      pagodaGeometry.dispose();
      surfaceMaterial.dispose();
      windowMaterial.dispose();
      pagodaMaterial.dispose();
      for (const key of Object.keys(BRIDGE_STYLE) as Array<keyof BridgeBatches>) {
        bridgeMaterials[key].dispose();
        bridgeBatches[key]?.dispose();
      }
    },
    [bridgeBatches, bridgeMaterials, pagodaGeometry, pagodaMaterial, surfacesGeometry, surfaceMaterial, windowMaterial]
  );

  return (
    <>
      <mesh
        name="night-river-surfaces"
        geometry={surfacesGeometry}
        material={surfaceMaterial}
        visible={night && plan.surfaces.positions.length > 0}
        frustumCulled={false}
        renderOrder={3}
      />
      <mesh
        name="night-river-windows"
        geometry={windowsGeometry}
        material={windowMaterial}
        visible={night && plan.windows.positions.length > 0}
        frustumCulled={false}
        renderOrder={4}
      />
      <mesh
        name="night-pagoda"
        geometry={pagodaGeometry}
        material={pagodaMaterial}
        visible={night && plan.pagoda.positions.length > 0}
        frustumCulled={false}
        renderOrder={4}
      />
      {world.bridges?.length
        ? (Object.keys(BRIDGE_STYLE) as Array<keyof BridgeBatches>).map((key) => {
            const geometry = bridgeBatches[key];
            if (!geometry) return null;
            return (
              <mesh
                key={key}
                name={`night-bridge-${key}`}
                geometry={geometry}
                material={bridgeMaterials[key]}
                visible={night}
                frustumCulled={false}
                renderOrder={2}
              />
            );
          })
        : null}
    </>
  );
}