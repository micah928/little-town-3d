import { useState } from "react";
import type { BoatTransform } from "../../simulation/boats/boat-types";
import { formatClockTime } from "../../simulation/clock/clock-types";
import type { TownSimulation } from "../../simulation/initialize-town-simulation";
import type { VehicleTransform } from "../../simulation/vehicles/vehicle-types";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import type { VehicleType } from "../../world/transport/transport-types";
import { useTransportUiStore } from "../stores/transport-ui-store";
import { selectBoatInScene, selectVehicleInScene } from "../shell/scene-selection";

type SceneKey = "market" | "cartBridge" | "boatBridge" | "dock" | "combined";

const SCENES: Array<{ key: SceneKey; label: string; hint: string }> = [
  { key: "market", label: "繁忙商业街", hint: "车流最多的那一分钟，俯视街道" },
  { key: "cartBridge", label: "货车穿虹桥", hint: "跟住一辆正在过桥的货车" },
  { key: "boatBridge", label: "漕船过虹桥", hint: "落桅漕船正穿桥洞" },
  { key: "dock", label: "码头装卸", hint: "船在泊位装货或卸货" },
  { key: "combined", label: "水陆联运", hint: "船运送达后转陆运" },
];

/** Bridge-capable carts: the scene wants cargo, not a sedan chair. */
const CART_TYPES: VehicleType[] = ["mule_cart", "horse_cart", "ox_cart"];
const MARKET_SCAN_MINUTES = 960;
const SCAN_MINUTES = 180;

function currentMinute(sim: TownSimulation): number {
  return Math.round(sim.engine.clock.totalMinutes % 1440);
}

/**
 * Steps the simulation one minute at a time (each step refreshes the store, so
 * panels follow the scan) until the probe returns a hit.
 */
function scanFor<T>(limit: number, probe: () => T | null): T | null {
  const store = useSimulationStore.getState();
  for (let step = 0; step <= limit; step += 1) {
    const hit = probe();
    if (hit) return hit;
    if (step === limit) break;
    store.advanceMinutes(1);
  }
  return null;
}

interface CombinedHit {
  x: number;
  z: number;
  label: string;
  shipTaskId: string;
}

/**
 * The five transport acceptance scenes. Every button replays the clock to the
 * minute the event happens, freezes it, and frames the event.
 */
/** How much cart and foot traffic sits on the market lanes at this instant. */
function marketActivity(sim: TownSimulation, market: MarketEdge[]): number {
  let score = 0;
  for (const vehicle of sim.engine.vehicleTransforms()) {
    if (vehicle.movementState !== "moving" && vehicle.movementState !== "turning") continue;
    if (nearMarketStreet(market, vehicle.position.x, vehicle.position.z)) score += 2;
  }
  for (const person of sim.engine.pedestrianTransforms()) {
    if (!person.walking) continue;
    if (nearMarketStreet(market, person.position.x, person.position.z)) score += 1;
  }
  return score;
}

interface StreetKnot {
  centre: { x: number; z: number };
  carts: number;
  walkers: number;
  /** Carts count double: a street needs vehicles to read as a working market. */
  score: number;
}

const KNOT_RADIUS = 26;
const MARKET_REACH = 22;

type MarketEdge = { points: { x: number; z: number }[] };

/** True when a point is within reach of a market lane (courtyards do not count). */
function nearMarketStreet(edges: MarketEdge[], x: number, z: number): boolean {
  for (const edge of edges) {
    for (let index = 0; index < edge.points.length - 1; index += 1) {
      const a = edge.points[index]!;
      const b = edge.points[index + 1]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz) || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (length * length)));
      if (Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) <= MARKET_REACH) return true;
    }
  }
  return false;
}

/** Densest knot of moving carts and walking residents on one market stretch. */
function streetKnot(sim: TownSimulation, market: MarketEdge[], radius = KNOT_RADIUS): StreetKnot | null {
  const carts = sim.engine
    .vehicleTransforms()
    .filter(
      (vehicle) =>
        (vehicle.movementState === "moving" || vehicle.movementState === "turning") &&
        nearMarketStreet(market, vehicle.position.x, vehicle.position.z),
    );
  const walkers = sim.engine
    .pedestrianTransforms()
    .filter((person) => person.walking && nearMarketStreet(market, person.position.x, person.position.z));
  const points = [
    ...carts.map((cart) => ({ x: cart.position.x, z: cart.position.z, cart: true })),
    ...walkers.map((person) => ({ x: person.position.x, z: person.position.z, cart: false })),
  ];
  if (points.length === 0) return null;
  let best: StreetKnot | null = null;
  for (const anchor of points) {
    let cartCount = 0;
    let walkerCount = 0;
    let sx = 0;
    let sz = 0;
    for (const other of points) {
      if (Math.hypot(other.x - anchor.x, other.z - anchor.z) > radius) continue;
      if (other.cart) cartCount += 1;
      else walkerCount += 1;
      sx += other.x;
      sz += other.z;
    }
    const score = cartCount * 2 + walkerCount;
    if (!best || score > best.score) {
      const total = cartCount + walkerCount;
      best = { centre: { x: sx / total, z: sz / total }, carts: cartCount, walkers: walkerCount, score };
    }
  }
  return best;
}

/** Street direction of the nearest market lane, so the camera backs down the road. */
function nearestMarketAxis(
  world: { roads: { edges?: { points: { x: number; z: number }[]; streetClass?: string }[] } },
  point: { x: number; z: number },
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const edge of world.roads.edges ?? []) {
    if (edge.streetClass !== "market-main") continue;
    const first = edge.points[0];
    const last = edge.points[edge.points.length - 1];
    if (!first || !last) continue;
    const gap = Math.min(
      Math.hypot(first.x - point.x, first.z - point.z),
      Math.hypot(last.x - point.x, last.z - point.z),
    );
    if (gap >= bestGap) continue;
    const length = Math.hypot(last.x - first.x, last.z - first.z) || 1;
    bestGap = gap;
    best = { x: (last.x - first.x) / length, z: (last.z - first.z) / length };
  }
  return best;
}

export function TransportSceneControl() {
  const [note, setNote] = useState("五个场景会直接跳到事件发生的那一分钟并暂停。");

  const startScene = (key: SceneKey): void => {
    const sim = useSimulationStore.getState().simulation;
    const town = useTownStore.getState();
    if (!sim) {
      setNote("模拟尚未就绪。");
      return;
    }
    const store = useSimulationStore.getState();
    const ui = useTransportUiStore.getState();

    if (key === "cartBridge" && (sim.town.bridges ?? []).length === 0) {
      setNote("这座城没有虹桥，先切到「汴京汴河」风格。");
      return;
    }
    if (key !== "market" && key !== "cartBridge" && sim.engine.boatTransforms().length === 0) {
      setNote("当前风格没有船舶，先切到「汴京汴河」风格。");
      return;
    }

    if (key === "market") {
      // The busiest street is the busiest knot of walkers AND carts, not the
      // hour with the most carts citywide: a lane with three carts spread over
      // 200 m still reads as empty.
      const market = (town.world.roads.edges ?? []).filter((edge) => edge.streetClass === "market-main");
      store.seekToMinute(360);
      let peakMinute = currentMinute(sim);
      let peakScore = 0;
      for (let step = 0; step <= MARKET_SCAN_MINUTES; step += 1) {
        const citywide = marketActivity(sim, market);
        if (citywide > peakScore) {
          peakScore = citywide;
          peakMinute = currentMinute(sim);
        }
        if (step < MARKET_SCAN_MINUTES) store.advanceMinutes(1);
      }
      if (peakScore === 0) {
        setNote("这十几个小时里商业街上没有车流与人流。");
        return;
      }
      // seekToMinute only moves forward; frame where the camera actually lands.
      store.seekToMinute(peakMinute);
      const knot = streetKnot(sim, market, 48);
      if (!knot) {
        setNote("商业街上没有找到成团的车流。");
        return;
      }
      const street = nearestMarketAxis(town.world, knot.centre);
      town.focusOn(knot.centre, {
        distance: 46,
        height: 30,
        y: 1.2,
        ...(street ? { along: street } : {}),
      });
      store.setPaused(true);
      setNote(
        formatClockTime(sim.engine.time) +
          " 已暂停：" +
          knot.carts +
          " 辆车、" +
          knot.walkers +
          " 名行人聚在商业街这一带。",
      );
      return;
    }

    if (key === "cartBridge") {
      const bridges = sim.town.bridges ?? [];
      const bridge = bridges.find((item) => item.type === "rainbow") ?? bridges[0];
      if (!bridge) {
        setNote("这座城没有虹桥，先切到「汴京汴河」风格。");
        return;
      }
      store.seekToMinute(360);
      const hit = scanFor<VehicleTransform>(
        SCAN_MINUTES,
        () =>
          sim.engine.vehicleTransforms().find(
            (vehicle) =>
              CART_TYPES.includes(vehicle.type) &&
              Math.abs(vehicle.position.x - bridge.center.x) < bridge.span / 2 &&
              vehicle.position.y > 1,
          ) ?? null,
      );
      if (!hit) {
        setNote("三小时内没有货车驶上虹桥桥面。");
        return;
      }
      selectVehicleInScene(hit.vehicleId);
      ui.setFollowVehicle(hit.vehicleId);
      ui.setFollowBoat(null);
      town.focusOn(hit.position, { distance: 18, height: 10, y: hit.position.y });
      store.setPaused(true);
      setNote(formatClockTime(sim.engine.time) + " 已暂停：" + hit.vehicleId + " 正驶过" + bridge.name + "桥面。");
      return;
    }

    if (key === "boatBridge") {
      const rainbow = (sim.town.bridges ?? []).find((item) => item.type === "rainbow");
      store.seekToMinute(420);
      const hit = scanFor<BoatTransform>(
        SCAN_MINUTES,
        () =>
          sim.engine.boatTransforms().find(
            (boat) =>
              boat.type === "caochuan" &&
              boat.mast.extension <= 0.4 &&
              (boat.mast.state === "lowering" || boat.mast.state === "lowered") &&
              (boat.navigationState === "sailing" || boat.navigationState === "waiting") &&
              (!rainbow || Math.abs(boat.position.x - rainbow.center.x) <= 12),
          ) ?? null,
      );
      if (!hit) {
        setNote("三小时内没有漕船在虹桥桥孔下落桅。");
        return;
      }
      selectBoatInScene(hit.boatId);
      ui.setFollowBoat(hit.boatId);
      ui.setFollowVehicle(null);
      town.focusOn({ x: hit.position.x, z: hit.position.z }, { distance: 24, height: 5, y: 1.2 });
      store.setPaused(true);
      setNote(
        formatClockTime(sim.engine.time) +
          " 已暂停：漕船 " +
          hit.boatId +
          " 桅杆仅余 " +
          Math.round(hit.mast.extension * 100) +
          "%，正穿过虹桥桥孔。",
      );
      return;
    }

    if (key === "dock") {
      store.seekToMinute(360);
      const hit = scanFor<BoatTransform>(
        SCAN_MINUTES,
        () =>
          sim.engine.boatTransforms().find(
            (boat) => boat.navigationState === "loading" || boat.navigationState === "unloading",
          ) ?? null,
      );
      if (!hit) {
        setNote("三小时内没有船靠泊装卸。");
        return;
      }
      selectBoatInScene(hit.boatId);
      ui.setFollowBoat(hit.boatId);
      ui.setFollowVehicle(null);
      town.focusOn({ x: hit.position.x, z: hit.position.z }, { distance: 34, height: 21, y: 1.4 });
      store.setPaused(true);
      const action = hit.navigationState === "loading" ? "装货" : "卸货";
      setNote(formatClockTime(sim.engine.time) + " 已暂停：" + hit.boatId + " 正在泊位" + action + "。");
      return;
    }

    store.seekToMinute(360);
    const hit = scanFor<CombinedHit>(SCAN_MINUTES, () => {
      const stats = sim.engine.logisticsStats();
      if (stats.cargoInTransit <= 0) return null;
      const delivered = sim.transport.logistics
        .taskList()
        .filter((task) => task.transportMode === "ship" && task.status === "delivered" && task.finishedAt !== undefined);
      if (delivered.length === 0) return null;
      const last = delivered.reduce((best, task) => ((task.finishedAt ?? 0) > (best.finishedAt ?? 0) ? task : best));
      const finishedAt = last.finishedAt;
      if (finishedAt === undefined) return null;
      if (sim.engine.clock.totalMinutes - finishedAt > SCAN_MINUTES) return null;
      const destination = sim.transport.logistics.facility(last.destinationLocationId);
      const warehouses = sim.transport.ports.facilities.filter((facility) => facility.kind === "warehouse");
      const anchor = destination ?? warehouses[0];
      if (!anchor) return null;
      return { x: anchor.position.x, z: anchor.position.z, label: anchor.label, shipTaskId: last.id };
    });
    if (!hit) {
      setNote("三小时内没有出现「船到 + 陆运转运」的联运货运差事。");
      return;
    }
    town.focusOn({ x: hit.x, z: hit.z }, { distance: 44, height: 32, y: 1.4 });
    store.setPaused(true);
    setNote(
      formatClockTime(sim.engine.time) +
        " 已暂停：" +
        hit.shipTaskId +
        " 船运送达，货物转入" +
        hit.label +
        "。",
    );
  };

  return (
    <div className="panel">
      <h2 className="panel-title">漕运校验</h2>
      <div className="action-stack">
        {SCENES.map((scene) => (
          <button key={scene.key} type="button" className="action-btn" onClick={() => startScene(scene.key)}>
            {scene.label} · {scene.hint}
          </button>
        ))}
      </div>
      <p className="panel-note">{note}</p>
    </div>
  );
}