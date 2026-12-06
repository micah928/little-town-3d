import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { TownProp } from "../../world/types";
import type { Season } from "../../simulation/calendar/calendar-types";
import { useSimulationStore } from "../store/useSimulationStore";
import { planPropBatches } from "./prop-batch";
import {
  advanceWindPhase,
  applyPropWind,
  createPropWindUniforms,
  windAmplitude,
  windFactor,
} from "./prop-wind";

const WIND_SAMPLE_SECONDS = 0.25;
const WIND_SMOOTH = 2.2;

/**
 * Draws street props as a handful of merged meshes: one vertex-coloured pass
 * for every plain part plus one per emissive variant (see prop-batch.ts).
 * The batches are attached imperatively because a rebuilt world hands us new
 * geometry, and `<primitive object>` cannot swap the object under a key.
 * Vegetation sways in the vertex shader (see prop-wind.ts); the geometry and
 * the draw calls stay exactly as they were.
 */
export function HistoricalPropRenderer({ props }: { props: TownProp[] }) {
  const group = useRef<THREE.Group>(null);
  const windUniforms = useMemo(() => createPropWindUniforms(), []);
  const windClock = useRef({
    sample: 0,
    factor: 0,
    target: 0,
    dirX: 0.82,
    dirZ: 0.5724,
    targetDirX: 0.82,
    targetDirZ: 0.5724,
  });

  // The calendar snapshot updates twice a second; a string selector keeps this
  // component from re-rendering (and the street from rebuilding) on every tick.
  // Eight buckets per season smooth the crown without rebuilding every frame.
  const seasonKey = useSimulationStore((s) => {
    const calendar = s.snapshot?.calendar;
    const snow = Math.round(
      (s.snapshot?.weather?.surfaces?.canopy.coverage ?? s.snapshot?.weather?.snowCoverage ?? 0) * 8
    ) / 8;
    if (!calendar) return "summer:8:" + snow;
    const { date } = calendar;
    const progress = (date.seasonDay - 1) / Math.max(1, date.seasonLength - 1);
    return (
      date.season + ":" + Math.min(8, Math.max(0, Math.floor(progress * 8))) + ":" + snow
    );
  });
  const season = seasonKey.slice(0, seasonKey.indexOf(":")) as Season;
  const rest = seasonKey.slice(seasonKey.indexOf(":") + 1).split(":");
  const seasonProgress = Number(rest[0]) / 8;
  const snowCoverage = Number(rest[1] ?? 0);

  const meshes = useMemo(
    () =>
      planPropBatches(props, { season, progress: seasonProgress, snowCoverage }).map((plan) => {
        const material = new THREE.MeshLambertMaterial({
          color: plan.color,
          vertexColors: plan.vertexColors,
        });
        // Only lit parts get an emissive term; passing undefined warns per material.
        if (plan.emissive) material.emissive = new THREE.Color(plan.color).multiplyScalar(plan.emissive);
        applyPropWind(material, windUniforms);
        const mesh = new THREE.Mesh(plan.geometry, material);
        mesh.name = `prop-batch-${plan.key}`;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        return mesh;
      }),
    [props, windUniforms, season, seasonProgress, snowCoverage]
  );

  useEffect(() => {
    const node = group.current;
    if (!node) return;
    node.add(...meshes);
    return () => {
      for (const mesh of meshes) {
        node.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    };
  }, [meshes]);

  // Weather is read at 0.25 s like the rest of the environment layer; the phase
  // keeps its own time so a paused clock still moves the leaves.
  useFrame((_, delta) => {
    const clock = windClock.current;
    const step = Math.min(0.25, Math.max(0, delta));
    clock.sample += step;
    if (clock.sample >= WIND_SAMPLE_SECONDS) {
      clock.sample = 0;
      const engine = useSimulationStore.getState().simulation?.engine;
      if (engine) {
        const state = engine.weather.stateAt(engine.clock.totalMinutes);
        clock.target = windFactor(state.windStrength);
        const bearing = state.windDirection ?? 0.61;
        clock.targetDirX = Math.cos(bearing);
        clock.targetDirZ = Math.sin(bearing);
      }
    }
    const k = 1 - Math.exp(-WIND_SMOOTH * step);
    clock.factor += (clock.target - clock.factor) * k;
    clock.dirX += (clock.targetDirX - clock.dirX) * k;
    clock.dirZ += (clock.targetDirZ - clock.dirZ) * k;
    const length = Math.hypot(clock.dirX, clock.dirZ) || 1;
    windUniforms.direction.value.set(clock.dirX / length, clock.dirZ / length);
    windUniforms.amplitude.value = windAmplitude(clock.factor);
    windUniforms.phase.value = advanceWindPhase(windUniforms.phase.value, step, clock.factor);
  });

  return <group ref={group} />;
}
