import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { TownProp } from "../../world/types";
import type { Season } from "../../simulation/calendar/calendar-types";
import { useSimulationStore } from "../store/useSimulationStore";
import { SNOW_SHEEN, snowSheenIntensity } from "../environment/snow-light";

const TRUNK_COLOR = "#7a6350";

/** One palette per season; the winter one is muted rather than bare, so the town keeps its silhouette. */
const SEASON_CANOPY: Record<Season, readonly string[]> = {
  spring: ["#7fae68", "#95bf7a", "#6f9d58", "#a9c88a"],
  summer: ["#6e9c5a", "#7eab68", "#5e8c4e", "#8cb878"],
  autumn: ["#b37a3c", "#c7924a", "#8f6234", "#d0a25a"],
  winter: ["#6f7566", "#7c8173", "#5d6558", "#8a8d7e"],
};
const SNOW_CANOPY = new THREE.Color("#e8eeeb");
const WINTER_EVERGREEN = "#46603f";
/** Summer is full; spring opens smaller; autumn thins; winter deciduous drops to a bare crown core. */
const CANOPY_SCALE: Record<Season, number> = { spring: 0.84, summer: 1, autumn: 0.94, winter: 0.56 };
const SEASON_ORDER: Season[] = ["spring", "summer", "autumn", "winter"];

function previousSeason(season: Season): Season {
  return SEASON_ORDER[(SEASON_ORDER.indexOf(season) + 3) % 4];
}

export function TreeRenderer({ trees }: { trees: TownProp[] }) {
  const seasonRef = useRef<Season | null>(null);
  const progressRef = useRef(0);
  const snowRef = useRef(0);

  const { trunkMesh, canopyMesh } = useMemo(() => {
    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 1.4, 6);
    trunkGeo.translate(0, 0.7, 0);

    const canopyGeo = new THREE.IcosahedronGeometry(1, 0);
    canopyGeo.translate(0, 2.1, 0);

    const trunkMat = new THREE.MeshStandardMaterial({ color: TRUNK_COLOR, roughness: 0.95 });
    const canopyMat = new THREE.MeshStandardMaterial({
      roughness: 0.85,
      flatShading: true,
      emissive: SNOW_SHEEN.clone(),
      emissiveIntensity: 0,
    });

    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, trees.length));
    const canopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, Math.max(1, trees.length));
    trunkMesh.count = trees.length;
    canopyMesh.count = trees.length;
    trunkMesh.castShadow = true;
    canopyMesh.castShadow = true;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const color = new THREE.Color();

    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      q.setFromAxisAngle(up, t.rotation);
      p.set(t.position.x, 0, t.position.z);
      s.set(t.scale, t.scale, t.scale);
      m.compose(p, q, s);
      trunkMesh.setMatrixAt(i, m);
      canopyMesh.setMatrixAt(i, m);
      color.set(SEASON_CANOPY.summer[i % SEASON_CANOPY.summer.length]);
      canopyMesh.setColorAt(i, color);
    }

    trunkMesh.instanceMatrix.needsUpdate = true;
    canopyMesh.instanceMatrix.needsUpdate = true;
    if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;

    return { trunkMesh, canopyMesh };
  }, [trees]);

  useFrame((_, delta) => {
    const engine = useSimulationStore.getState().simulation?.engine;
    if (!engine) return;
    const season = engine.clock.time.calendar?.season ?? "summer";
    const calendar = engine.clock.time.calendar;
    const rawProgress = calendar ? (calendar.seasonDay - 1) / Math.max(1, calendar.seasonLength - 1) : 0.5;
    const progress = Math.max(0, Math.min(1, rawProgress));
    const targetSnow =
      engine.weather.climateFor(engine.clock.totalMinutes).surfaces?.canopy.coverage ?? 0;
    const nextSnow = snowRef.current + (targetSnow - snowRef.current) * Math.min(1, delta * 2.5);
    // Canopy snow is a colour lerp, so at night it needs the same sheen the
    // ground and roofs get or the trees look bare while the town is buried.
    (canopyMesh.material as THREE.MeshStandardMaterial).emissiveIntensity =
      snowSheenIntensity(engine.clock.time.minuteOfDay, nextSnow) * 0.6;
    const seasonChanged = season !== seasonRef.current;
    const progressChanged = Math.abs(progress - progressRef.current) > 0.004;
    const snowChanged = Math.abs(nextSnow - snowRef.current) > 0.004;
    if (!seasonChanged && !progressChanged && !snowChanged) return;
    seasonRef.current = season;
    progressRef.current = progress;
    snowRef.current = nextSnow;
    const palette = SEASON_CANOPY[season];
    const priorPalette = SEASON_CANOPY[previousSeason(season)];
    const eased = progress * progress * (3 - 2 * progress);
    const fromColor = new THREE.Color();
    const toColor = new THREE.Color();
    const color = new THREE.Color();
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < trees.length; i++) {
      const tree = trees[i];
      const evergreen = i % 5 === 0;
      const currentCrown = season === "winter" && !evergreen ? 0.34 : CANOPY_SCALE[season];
      const priorCrown = previousSeason(season) === "winter" ? 0.34 : CANOPY_SCALE[previousSeason(season)];
      const crown = priorCrown + (currentCrown - priorCrown) * eased;
      quaternion.setFromAxisAngle(up, tree.rotation);
      position.set(tree.position.x, 0, tree.position.z);
      scale.set(tree.scale * crown, tree.scale * crown, tree.scale * crown);
      matrix.compose(position, quaternion, scale);
      canopyMesh.setMatrixAt(i, matrix);
      fromColor.set(priorPalette[i % priorPalette.length]);
      toColor.set(season === "winter" && evergreen ? WINTER_EVERGREEN : palette[i % palette.length]);
      color.copy(fromColor).lerp(toColor, eased).lerp(SNOW_CANOPY, nextSnow * 0.58);
      canopyMesh.setColorAt(i, color);
    }
    canopyMesh.instanceMatrix.needsUpdate = true;
    if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <primitive object={trunkMesh} />
      <primitive object={canopyMesh} />
    </group>
  );
}
