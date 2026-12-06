import { useCallback, useMemo, useState } from "react";
import { formatClockTime } from "../../simulation/clock/clock-types";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import {
  CAMERA_PRESET_GROUPS,
  CAMERA_PRESETS,
  resolveCameraShot,
  type CameraPresetId,
  type CameraShot,
} from "../../render/camera/camera-presets";
import type { TownSimulation } from "../../simulation/initialize-town-simulation";

/**
 * The three acceptance scenes, each pinned to a minute where the scene really
 * happens. Reaching them by replaying at 60x cannot be done in a headless
 * browser (2-5 fps), so every button drives the simulation clock directly.
 */
type SceneKey = "bridge" | "street" | "boatman";

const SCENES: Array<{ key: SceneKey; label: string; hint: string }> = [
  { key: "bridge", label: "过虹桥", hint: "南岸出发 → 过虹桥 → 北岸酒楼" },
  { key: "street", label: "商业街人流", hint: "多职业走向茶坊酒楼商铺" },
  { key: "boatman", label: "船夫上码头", hint: "船夫步行到码头开工" },
];

const MAX_SCAN_MINUTES = 180;

function clockLabel(sim: TownSimulation): string {
  return formatClockTime(sim.engine.time);
}

function edgeIds(sim: TownSimulation, predicate: (edge: TownSimulation["navigation"]["network"]["edges"][number]) => boolean): Set<string> {
  return new Set(sim.navigation.network.edges.filter(predicate).map((edge) => edge.id));
}

function walkingOn(sim: TownSimulation, residentId: string, edges: Set<string>): boolean {
  const view = sim.engine.navigationView(residentId);
  if (!view || view.runtime.navigationState !== "moving") return false;
  return view.path.edgeIds.some((id) => edges.has(id));
}

function currentMinute(sim: TownSimulation): number {
  return Math.round(sim.engine.clock.totalMinutes % 1440);
}

/** Nearest bridge deck centre, so scene A frames the walker on the arch itself. */
function nearestBridgeDistance(sim: TownSimulation, point: { x: number; z: number }): number {
  let best = Number.POSITIVE_INFINITY;
  for (const bridge of sim.town.bridges ?? []) {
    best = Math.min(best, Math.hypot(point.x - bridge.center.x, point.z - bridge.center.z));
  }
  return best;
}

interface WalkerPoint {
  id: string;
  name: string;
  occupationId?: string | null;
  x: number;
  z: number;
}

interface WalkerCluster {
  x: number;
  z: number;
  names: string[];
  count: number;
  /** Crowd weight used to choose the peak minute: walkers plus nearby shops. */
  score: number;
}

/** Residents currently walking along one of the given edges. */
function marketWalkers(
  sim: TownSimulation,
  rows: Array<{ id: string; name: string; occupationId?: string | null }>,
  edges: Set<string>,
): WalkerPoint[] {
  const walkers: WalkerPoint[] = [];
  for (const row of rows) {
    const view = sim.engine.navigationView(row.id);
    if (!view || view.runtime.navigationState !== "moving") continue;
    if (!view.path.edgeIds.some((id) => edges.has(id))) continue;
    walkers.push({
      id: row.id,
      name: row.name,
      occupationId: row.occupationId,
      x: view.currentPoint.x,
      z: view.currentPoint.z,
    });
  }
  return walkers;
}

/**
 * The knot of walkers worth framing: the crowd counts, and so do the storefronts
 * around it, so the shot prefers a stretch of street that reads as a market.
 */
function densestCluster(
  walkers: WalkerPoint[],
  shops: Array<{ x: number; z: number }>,
  radius = 26,
): WalkerCluster | null {
  if (walkers.length === 0) return null;
  let seed = walkers[0];
  let seedScore = -1;
  for (const walker of walkers) {
    const neighbours = walkers.filter((other) => Math.hypot(other.x - walker.x, other.z - walker.z) <= radius);
    const nearbyShops = shops.filter((shop) => Math.hypot(shop.x - walker.x, shop.z - walker.z) <= radius).length;
    const score = neighbours.length * 2 + Math.min(nearbyShops, 10);
    if (score > seedScore) {
      seedScore = score;
      seed = walker;
    }
  }
  const near = walkers.filter((other) => Math.hypot(other.x - seed.x, other.z - seed.z) <= radius);
  return {
    x: near.reduce((sum, walker) => sum + walker.x, 0) / near.length,
    z: near.reduce((sum, walker) => sum + walker.z, 0) / near.length,
    names: near.map((walker) => walker.name).slice(0, 3),
    count: near.length,
    score: seedScore,
  };
}

/** Unit direction of the commercial street nearest to a point. */
function streetAxisNear(
  sim: TownSimulation,
  edges: Set<string>,
  point: { x: number; z: number },
): { x: number; z: number } | null {
  let bestDistance = Number.POSITIVE_INFINITY;
  let axis: { x: number; z: number } | null = null;
  for (const edge of sim.navigation.network.edges) {
    if (!edges.has(edge.id) || edge.points.length < 2) continue;
    let nearest = Number.POSITIVE_INFINITY;
    for (const sample of edge.points) {
      nearest = Math.min(nearest, Math.hypot(sample.x - point.x, sample.z - point.z));
    }
    if (nearest >= bestDistance) continue;
    const first = edge.points[0];
    const last = edge.points[edge.points.length - 1];
    const length = Math.hypot(last.x - first.x, last.z - first.z);
    if (length < 1) continue;
    bestDistance = nearest;
    axis = { x: (last.x - first.x) / length, z: (last.z - first.z) / length };
  }
  return axis;
}

export function SceneControl() {
  const [note, setNote] = useState("场景会直接跳到事件发生的那一分钟。");
  const world = useTownStore((state) => state.world);
  const preset = useTownStore((state) => state.cameraPreset);
  const setCameraPreset = useTownStore((state) => state.setCameraPreset);
  // Whether a view exists is a property of the generated city, not of the table:
  // a city without a temple must grey out 癸 instead of pointing at open ground.
  const shots = useMemo(() => {
    const table = {} as Record<CameraPresetId, CameraShot>;
    for (const definition of CAMERA_PRESETS) table[definition.id] = resolveCameraShot(world, definition.id);
    return table;
  }, [world]);

  /** Replays one minute at a time so pedestrian planning keeps running. */
  const scan = useCallback((sim: TownSimulation, predicate: () => string | null): string | null => {
    const store = useSimulationStore.getState();
    for (let step = 0; step < MAX_SCAN_MINUTES; step++) {
      const hit = predicate();
      if (hit) return hit;
      store.seekToMinute(currentMinute(sim) + 1);
    }
    return null;
  }, []);

  const startScene = useCallback(
    (key: SceneKey) => {
      const sim = useSimulationStore.getState().simulation;
      const town = useTownStore.getState();
      if (!sim || town.config.stylePreset !== "northern-song-bianjing") {
        setNote("场景需要先切到「汴京汴河」风格。");
        return;
      }
      const store = useSimulationStore.getState();
      const follow = store.followResident;
      const rows = store.rows;
      // Every scene is a frozen moment: leaving the clock running would let the
      // walkers leave the frame between the seek and the screenshot.
      const freeze = () => store.setPaused(true);

      if (key === "bridge") {
        const bridges = edgeIds(sim, (edge) => edge.kind === "bridge");
        useSimulationStore.getState().seekToMinute(345);
        const found = scan(sim, () => {
          const walker = rows.find((row) => {
            if (!walkingOn(sim, row.id, bridges)) return false;
            const view = sim.engine.navigationView(row.id);
            if (!view) return false;
            // The deck is lifted by the arch, so a walker above ground is on it;
            // the remaining-distance test rejects someone arriving at the bridgehead.
            const lifted = view.currentPoint.y > 1;
            return lifted && nearestBridgeDistance(sim, view.currentPoint) <= 16 && view.remainingDistance > 12;
          });
          return walker ? walker.id : null;
        });
        if (!found) {
          setNote("接下来三小时没有人过桥。");
          return;
        }
        town.setCameraPreset("B");
        follow(found);
        freeze();
        const name = rows.find((row) => row.id === found)?.name ?? found;
        setNote(`${clockLabel(sim)} 已暂停：${name} 正在虹桥桥面上。`);
        return;
      }

      if (key === "street") {
        // Only the through-street here: the bridge has a scene of its own.
        const market = edgeIds(sim, (edge) => edge.kind === "street" && edge.streetClass === "market-main");
        // Sweep one full day for the minute carrying the most walkers. Stepping
        // through seekToMinute would refresh React 1440 times, so the engine is
        // advanced directly and the store is refreshed after the choice.
        const shops = (town.world.shops ?? []).map((shop) => ({ x: shop.entrance.x, z: shop.entrance.z }));
        store.seekToMinute(360);
        let peakMinute = currentMinute(sim);
        let peakCount = 0;
        let peakScore = -1;
        for (let step = 0; step < 720; step += 1) {
          const walkers = marketWalkers(sim, rows, market);
          // Pick the minute that puts the largest group inside one camera frame,
          // not merely the most walkers scattered across the whole city.
          const best = walkers.length > 0 ? densestCluster(walkers, shops) : null;
          if (best && best.score > peakScore) {
            peakScore = best.score;
            peakCount = best.count;
            peakMinute = currentMinute(sim);
          }
          sim.engine.fastForward(1);
        }
        if (peakCount < 3) {
          store.seekToMinute(peakMinute);
          setNote("全天商业街上都凑不出三股人流。");
          return;
        }
        // seekToMinute only moves forward, so this lands on the same minute of
        // the following day; the cluster is recomputed where the camera lands.
        store.seekToMinute(peakMinute);
        const cluster = densestCluster(marketWalkers(sim, rows, market), shops);
        if (!cluster) {
          setNote(`${clockLabel(sim)} 是全天人流峰值，但这一刻街上没有人。`);
          return;
        }
        follow(null);
        freeze();
        const axis = streetAxisNear(sim, market, cluster);
        // Look down the half of the street that has storefronts on it.
        let along = axis;
        if (axis) {
          const forward = shops.filter((shop) => {
            const dx = shop.x - cluster.x;
            const dz = shop.z - cluster.z;
            const t = dx * axis.x + dz * axis.z;
            return t > 0 && t < 45 && Math.abs(dx * axis.z - dz * axis.x) < 12;
          }).length;
          const backward = shops.filter((shop) => {
            const dx = shop.x - cluster.x;
            const dz = shop.z - cluster.z;
            const t = dx * axis.x + dz * axis.z;
            return t < 0 && t > -45 && Math.abs(dx * axis.z - dz * axis.x) < 12;
          }).length;
          if (backward > forward) along = { x: -axis.x, z: -axis.z };
        }
        town.focusOn(cluster, { distance: 30, height: 22, y: 1.2, ...(along ? { along } : {}) });
        setNote(`${clockLabel(sim)} 已暂停：${cluster.names.join("、")} 等 ${cluster.count} 人正走在这条商业街上。`);
        return;
      }

      const boatman = rows.find((row) => row.occupationId === "boat-owner" || row.occupationId === "boatman");
      if (!boatman) {
        setNote("这座城目前没有船夫。");
        return;
      }
      // His walk is barely a simulated minute long, so minute stepping can never
      // observe it: approach the departure minute, then nudge in 0.1-minute steps.
      useSimulationStore.getState().seekToMinute(323);
      // Only his trip to the dock closes the loop with the schedule, and only while
      // he is still on the road: once he arrives the scene is a standing figure.
      const advance = useSimulationStore.getState().advanceMinutes;
      let found: string | null = null;
      for (let step = 0; step < 300 && !found; step++) {
        const view = sim.engine.navigationView(boatman.id);
        const toDock = view ? view.path.targetLocationId.startsWith("dock-") : false;
        if (view?.runtime.navigationState === "moving" && toDock && view.progress > 0.6 && view.progress < 0.88) {
          found = boatman.id;
        } else {
          advance(0.1);
        }
      }
      if (!found) {
        setNote(`${boatman.name} 今天没有步行外出。`);
        return;
      }
      follow(found);
      freeze();
      setNote(`${clockLabel(sim)} 已暂停：船夫 ${boatman.name} 正在走向码头。`);
    },
    [scan],
  );

  return (
    <>
      <div className="panel">
        <h2 className="panel-title">览胜图 · 十二景</h2>
        {CAMERA_PRESET_GROUPS.map((group) => (
          <div key={group.id}>
            <p className="panel-note">{group.label}</p>
            <div className="action-stack">
              {CAMERA_PRESETS.filter((definition) => definition.group === group.id).map((definition) => {
                const available = shots[definition.id].available;
                return (
                  <button
                    key={definition.id}
                    type="button"
                    className={`action-btn${preset === definition.id ? " active" : ""}`}
                    disabled={!available}
                    title={available ? definition.hint : "这座城暂时没有这一景的落脚点"}
                    onClick={() => setCameraPreset(definition.id)}
                  >
                    {definition.stem} · {definition.title}
                    {available ? "" : " · 暂不可用"}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <p className="panel-note">切景只移动机位，不改时钟、天气与居民。</p>
      </div>
      <div className="panel">
        <h2 className="panel-title">验收场景</h2>
        <div className="action-stack">
          {SCENES.map((scene) => (
            <button key={scene.key} type="button" className="action-btn" onClick={() => startScene(scene.key)}>
              {scene.label} · {scene.hint}
            </button>
          ))}
        </div>
        <p className="panel-note">{note}</p>
      </div>
    </>
  );
}
