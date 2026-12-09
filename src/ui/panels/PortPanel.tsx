import { useEffect, useState } from "react";
import type { PortSummary } from "../../simulation/transport-runtime";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import { useTransportUiStore } from "../stores/transport-ui-store";
import { selectBoatInScene } from "../shell/scene-selection";
import { formatNumber, useTransportPoll } from "./TransportPanel";

const KIND_LABELS: Record<string, string> = {
  dock: "码头",
  warehouse: "货栈",
  shop: "店铺",
};

const KIND_ORDER: Record<string, number> = { dock: 0, warehouse: 1, shop: 2 };
const MAX_VISIBLE_PORTS = 24;
const FIRST_COMMIT_PORTS = 10;
const PORT_BATCH = 7;

/** One commit for the first screenful, then small follow-up commits for the rest. */
function useProgressiveCount(total: number): number {
  const [limit, setLimit] = useState(FIRST_COMMIT_PORTS);
  useEffect(() => {
    if (limit >= total) return;
    const id = window.setTimeout(() => setLimit(limit + PORT_BATCH), 16);
    return () => window.clearTimeout(id);
  }, [limit, total]);
  return Math.min(limit, total);
}

/** Docks, warehouses and shop fronts with their live cargo and berth occupancy. */
export function PortPanel() {
  const ports = useTransportPoll<PortSummary[]>(() => {
    const sim = useSimulationStore.getState().simulation;
    return sim?.engine.transportSummary()?.ports ?? [];
  });
  const selectedBoatId = useTransportUiStore((state) => state.selectedBoatId);
  const shown = useProgressiveCount(Math.min(ports.length, MAX_VISIBLE_PORTS));

  const focusPort = (portId: string): void => {
    const sim = useSimulationStore.getState().simulation;
    const facility = sim?.transport.ports.facilities.find((candidate) => candidate.id === portId);
    if (!facility) return;
    useTownStore.getState().focusOn(
      { x: facility.position.x, z: facility.position.z },
      { distance: 28, height: 18, y: 1.5 },
    );
  };

  if (ports.length === 0) {
    return (
      <div className="panel pp-panel" data-pp-frame="record">
        <h2 className="panel-title">津渡泊位</h2>
        <p className="pp-subtitle">当前风格没有装卸点</p>
        <p className="pp-empty">当前风格没有装卸点。</p>
      </div>
    );
  }

  const ordered = [...ports].sort(
    (a, b) => (KIND_ORDER[a.kind] ?? 3) - (KIND_ORDER[b.kind] ?? 3) || a.label.localeCompare(b.label),
  );
  const visible = ordered.slice(0, MAX_VISIBLE_PORTS);
  const docked = visible.reduce((sum, port) => sum + port.dockedBoatIds.length, 0);
  const vehicles = visible.reduce((sum, port) => sum + port.vehicleIds.length, 0);
  const stored = visible.reduce((sum, port) => sum + port.storedWeight, 0);
  const listed = visible.slice(0, shown);
  const countOf = (kind: string): number => visible.filter((port) => (port.kind ?? "") === kind).length;
  const groups = (Object.keys(KIND_LABELS) as string[])
    .map((kind) => ({
      kind,
      label: KIND_LABELS[kind],
      items: listed.filter((port) => (port.kind ?? "") === kind),
      total: countOf(kind),
    }))
    .filter((group) => group.total > 0);

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">津渡泊位</h2>
      <p className="pp-subtitle">
        共 {ports.length} 个装卸点 · 显示前 {visible.length} 个 · 按设施类型分块
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 12.5h13" />
              <path d="M4.5 12.5V8M13.5 12.5V8" />
              <path d="M3 8h12" />
            </svg>
            在泊船
          </dt>
          <dd>
            <b>{docked}</b>
            <span className="pp-unit">艘</span>
            <span className="pp-state">显示范围内 · 共 {visible.length} 点</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 12h9V6H5.5L2.5 8.5V12z" />
              <circle cx="6" cy="13.5" r="1.2" />
              <circle cx="11" cy="13.5" r="1.2" />
            </svg>
            在场车
          </dt>
          <dd>
            <b>{vehicles}</b>
            <span className="pp-unit">辆</span>
            <span className="pp-state">装卸区内的车马</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <rect x="3.5" y="4" width="11" height="10" />
              <path d="M3.5 8h11M9 4v10" />
            </svg>
            存量
          </dt>
          <dd>
            <b>{formatNumber(stored, 1)}</b>
            <span className="pp-unit">石</span>
            <span className="pp-state">显示范围内堆场合计</span>
          </dd>
        </div>
      </dl>
      {groups.map((group) => (
        <section key={group.kind} className="pp-module">
          <div className="pp-module-head">
            <h3>{group.label}</h3>
            <span>{group.total} 处</span>
          </div>
          {group.items.map((port) => (
            <div key={port.id} className="pp-block">
              <div className="pp-block-head">
                {port.label}
                <span>
                  存量 {formatNumber(port.storedWeight, 1)} · {port.stackCount} 堆 · 泊 {port.dockedBoatIds.length} · 车{" "}
                  {port.vehicleIds.length}
                </span>
              </div>
              <div className="pp-controls">
                <button type="button" className="pp-btn" onClick={() => focusPort(port.id)}>
                  定位
                </button>
              </div>
              {port.dockedBoatIds.length > 0 && (
                <div className="pp-chips">
                  {port.dockedBoatIds.map((boatId) => (
                    <button
                      key={boatId}
                      type="button"
                      className="pp-chip"
                      aria-pressed={boatId === selectedBoatId}
                      onClick={() => selectBoatInScene(boatId, { focus: true })}
                    >
                      {boatId}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </section>
      ))}
      <ul className="pp-missing">
        <li>
          MISSING_PORT_DATA：装卸点只报存量（storedWeight），数据层没有每处仓储容量上限，故本面板不给占用率与满载预警。
        </li>
      </ul>
    </div>
  );
}
