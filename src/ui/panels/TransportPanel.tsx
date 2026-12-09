import { useEffect, useRef, useState } from "react";
import type { TransportSummary } from "../../simulation/transport-runtime";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTransportUiStore, type TransportLayerId } from "../stores/transport-ui-store";

/**
 * Transport panels refresh on a timer instead of subscribing to frame data: the
 * entity transforms belong to the render layer, and 500 ms is the cadence the
 * simulation already publishes its own snapshot at.
 */
export const TRANSPORT_POLL_MS = 500;

/**
 * Reads one slice of transport data every intervalMs. The reader lives in a ref so
 * a panel can rebuild its closure without restarting the interval, and the store is
 * re-read on every tick so a regenerated town is picked up automatically.
 */
export function useTransportPoll<T>(read: () => T, intervalMs: number = TRANSPORT_POLL_MS): T {
  const [value, setValue] = useState<T>(read);
  const readRef = useRef(read);
  readRef.current = read;
  useEffect(() => {
    const tick = (): void => setValue(readRef.current());
    tick();
    const timer = window.setInterval(tick, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return value;
}

export function useTransportSummary(): TransportSummary | null {
  return useTransportPoll<TransportSummary | null>(
    () => useSimulationStore.getState().simulation?.engine.transportSummary() ?? null,
  );
}

export function formatNumber(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

interface LayerToggle {
  id: TransportLayerId;
  label: string;
}

const LAYER_TOGGLES: LayerToggle[] = [
  { id: "roads", label: "道路网" },
  { id: "waterway", label: "航道" },
  { id: "dockSlots", label: "泊位" },
  { id: "bridgeClearance", label: "桥梁净空" },
  { id: "routes", label: "路线" },
];

/** Fleet totals plus the network size and the five debug layers. */
export function TransportPanel() {
  const summary = useTransportSummary();
  const showRoadNetwork = useTransportUiStore((state) => state.showRoadNetwork);
  const showWaterway = useTransportUiStore((state) => state.showWaterway);
  const showDockSlots = useTransportUiStore((state) => state.showDockSlots);
  const showRoutes = useTransportUiStore((state) => state.showRoutes);
  const showBridgeClearance = useTransportUiStore((state) => state.showBridgeClearance);
  const toggleLayer = useTransportUiStore((state) => state.toggleLayer);

  if (!summary) {
    return (
      <div className="panel pp-panel" data-pp-frame="record">
        <h2 className="panel-title">舟车簿</h2>
        <p className="pp-empty">模拟准备中…</p>
      </div>
    );
  }

  const activeLayers: Record<TransportLayerId, boolean> = {
    roads: showRoadNetwork,
    waterway: showWaterway,
    dockSlots: showDockSlots,
    routes: showRoutes,
    bridgeClearance: showBridgeClearance,
  };
  const vehicles = summary.vehicles;
  const boats = summary.boats;
  const network = summary.network;
  const activeCount = (Object.keys(activeLayers) as TransportLayerId[]).filter(
    (id) => activeLayers[id],
  ).length;

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">舟车簿</h2>
      <p className="pp-subtitle">
        车辆 {vehicles.total} 辆 · 舟船 {boats.total} 艘 · 图层 {activeCount} / {LAYER_TOGGLES.length} 开
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 12h9V6H5.5L2.5 8.5V12z" />
              <circle cx="6" cy="13.5" r="1.2" />
              <circle cx="11" cy="13.5" r="1.2" />
            </svg>
            车辆
          </dt>
          <dd>
            <b>{vehicles.total}</b>
            <span className="pp-unit">辆</span>
            <span className="pp-state">行驶 {vehicles.moving} · 等待 {vehicles.waiting}</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 13.5h4l3-8 3 5h3" />
            </svg>
            均速
          </dt>
          <dd>
            <b>{formatNumber(vehicles.averageSpeed, 2)}</b>
            <span className="pp-unit">m/s</span>
            <span className="pp-state">总里程 {formatNumber(vehicles.totalDistance, 0)} m</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M3 11.5h12l-2 3H5l-2-3z" />
              <path d="M9 4v6M9 4.6l3.2 5.4" />
            </svg>
            舟船
          </dt>
          <dd>
            <b>{boats.total}</b>
            <span className="pp-unit">艘</span>
            <span className="pp-state">航行 {boats.sailing} · 泊靠 {boats.docked}</span>
          </dd>
        </div>
      </dl>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>车</h3>
          <span>{vehicles.total} 辆</span>
        </div>
        <div className="pp-rows">
          <div><dt>车辆</dt><dd>{vehicles.total}</dd></div>
          <div><dt>行驶</dt><dd>{vehicles.moving}</dd></div>
          <div><dt>等待</dt><dd>{vehicles.waiting}</dd></div>
          <div><dt>装货</dt><dd>{vehicles.loading}</dd></div>
          <div><dt>受阻</dt><dd>{vehicles.blocked}</dd></div>
          <div><dt>均速</dt><dd>{formatNumber(vehicles.averageSpeed, 2)} m/s</dd></div>
        </div>
      </section>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>舟</h3>
          <span>{boats.total} 艘</span>
        </div>
        <div className="pp-rows">
          <div><dt>船舶</dt><dd>{boats.total}</dd></div>
          <div><dt>航行</dt><dd>{boats.sailing}</dd></div>
          <div><dt>待泊</dt><dd>{boats.waiting}</dd></div>
          <div><dt>泊靠</dt><dd>{boats.docked}</dd></div>
          <div><dt>装卸</dt><dd>{boats.unloading}</dd></div>
          <div><dt>受阻</dt><dd>{boats.blocked}</dd></div>
        </div>
      </section>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>路网与航道</h3>
          <span>装卸区 {network.loadingZones} · 泊位 {network.dockingSlots}</span>
        </div>
        <div className="pp-rows">
          <div><dt>路网</dt><dd>{network.nodes} 节点 / {network.edges} 边</dd></div>
          <div><dt>窄路</dt><dd>{network.narrowEdges}</dd></div>
          <div><dt>桥面</dt><dd>{network.bridgeEdges}</dd></div>
          <div><dt>装卸区</dt><dd>{network.loadingZones}</dd></div>
          <div><dt>航道</dt><dd>{network.waterwayNodes} 节点 / {network.waterwayEdges} 边</dd></div>
          <div><dt>泊位</dt><dd>{network.dockingSlots}</dd></div>
          <div><dt>总里程</dt><dd>{formatNumber(vehicles.totalDistance, 0)} m</dd></div>
        </div>
      </section>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>图层</h3>
          <span>{activeCount} / {LAYER_TOGGLES.length} 开</span>
        </div>
        <div className="pp-chips">
          {LAYER_TOGGLES.map((layer) => (
            <button
              key={layer.id}
              type="button"
              className="pp-chip"
              aria-pressed={activeLayers[layer.id]}
              onClick={() => toggleLayer(layer.id)}
            >
              {layer.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
