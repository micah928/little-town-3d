import type { VehicleMovementState, VehicleTransform } from "../../simulation/vehicles/vehicle-types";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { VEHICLE_LABELS } from "../../world/transport/transport-types";
import { useTransportUiStore } from "../stores/transport-ui-store";
import { clearSceneSelection, selectVehicleInScene } from "../shell/scene-selection";
import { formatNumber, useTransportPoll } from "./TransportPanel";
import { UI_TERMS } from "../labels/bianjing-labels";

const STATE_LABELS: Record<VehicleMovementState, string> = {
  idle: "空闲",
  loading: "装货",
  ready: "待发",
  moving: "行驶",
  slowing: "减速",
  waiting: "等待",
  turning: "转向",
  unloading: "卸货",
  blocked: "受阻",
  arrived: "到达",
};

const STATE_TONES: Record<VehicleMovementState, string> = {
  idle: "idle",
  loading: "pending",
  ready: "pending",
  moving: "moving",
  slowing: "moving",
  waiting: "pending",
  turning: "moving",
  unloading: "pending",
  blocked: "blocked",
  arrived: "arrived",
};

const ON_ROAD: ReadonlySet<VehicleMovementState> = new Set<VehicleMovementState>([
  "moving",
  "slowing",
  "turning",
]);

function badgeTone(state: VehicleMovementState): string {
  return STATE_TONES[state];
}

/** Selected vehicle detail plus the whole fleet list, refreshed at 2 Hz. */
export function VehicleDetailPanel() {
  const vehicles = useTransportPoll<VehicleTransform[]>(
    () => useSimulationStore.getState().simulation?.engine.vehicleTransforms() ?? [],
  );
  const selectedVehicleId = useTransportUiStore((state) => state.selectedVehicleId);
  const followVehicleId = useTransportUiStore((state) => state.followVehicleId);
  const setFollowVehicle = useTransportUiStore((state) => state.setFollowVehicle);

  const selected = vehicles.find((vehicle) => vehicle.vehicleId === selectedVehicleId) ?? null;
  const following = selected !== null && followVehicleId === selected.vehicleId;
  const onRoad = vehicles.filter((vehicle) => ON_ROAD.has(vehicle.movementState));
  const blocked = vehicles.filter((vehicle) => vehicle.movementState === "blocked");
  const loadTotal = vehicles.reduce((sum, vehicle) => sum + vehicle.load, 0);
  const capacityTotal = vehicles.reduce((sum, vehicle) => sum + vehicle.capacity, 0);
  const loadRatio = capacityTotal > 0 ? Math.min(1, loadTotal / capacityTotal) : 0;

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">车马详情</h2>
      <p className="pp-subtitle">
        {selected
          ? `选中 ${VEHICLE_LABELS[selected.type]} · ${selected.vehicleId}${following ? " · 镜头跟随中" : ""}`
          : "未选中车马 · 下方车队任一行为一车"}
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 12h9V6H5.5L2.5 8.5V12z" />
              <circle cx="6" cy="13.5" r="1.2" />
              <circle cx="11" cy="13.5" r="1.2" />
            </svg>
            车队
          </dt>
          <dd>
            <b>{vehicles.length}</b>
            <span className="pp-unit">辆</span>
            <span className="pp-state">在途 {onRoad.length} 辆</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 13.5h4l3-8 3 5h3" />
            </svg>
            在途
          </dt>
          <dd>
            <b>{onRoad.length}</b>
            <span className="pp-unit">辆</span>
            <span className="pp-state">受阻 {blocked.length} 辆</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <rect x="3.5" y="5" width="11" height="8" />
              <path d="M3.5 9h11" />
            </svg>
            载货
          </dt>
          <dd>
            <b>{formatNumber(loadTotal, 0)}</b>
            <span className="pp-unit">/ {formatNumber(capacityTotal, 0)}</span>
            <span className="pp-state">满载 {Math.round(loadRatio * 100)}%</span>
          </dd>
        </div>
      </dl>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>选中车马</h3>
          <span>{selected ? selected.vehicleId : "未选中"}</span>
        </div>
        {selected ? (
          <>
            <div className="pp-rows">
              <div>
                <dt>编号</dt>
                <dd>{selected.vehicleId}</dd>
              </div>
              <div>
                <dt>类型</dt>
                <dd>{VEHICLE_LABELS[selected.type]}</dd>
              </div>
              <div>
                <dt>状态</dt>
                <dd>
                  <span className="pp-badge" data-tone={badgeTone(selected.movementState)}>
                    {STATE_LABELS[selected.movementState]}
                  </span>
                </dd>
              </div>
              <div>
                <dt>速度</dt>
                <dd>{formatNumber(selected.speed, 2)} m/s</dd>
              </div>
              <div>
                <dt>载重</dt>
                <dd>
                  <progress
                    className="pp-bar"
                    value={selected.load}
                    max={Math.max(1, selected.capacity)}
                    data-tone="accent"
                  />
                  <span className="pp-formula">
                    <b>{formatNumber(selected.load, 0)}</b>
                    <i>/</i>
                    <b>{selected.capacity}</b>
                  </span>
                </dd>
              </div>
              <div>
                <dt>车夫</dt>
                <dd>
                  {selected.crew} 人{selected.animals > 0 ? " · 牲口 " + selected.animals : ""}
                </dd>
              </div>
              <div>
                <dt>位置</dt>
                <dd>
                  {formatNumber(selected.position.x, 1)}, {formatNumber(selected.position.z, 1)}
                </dd>
              </div>
              <div>
                <dt>路线</dt>
                <dd>{selected.hasRoute ? `执行${UI_TERMS.logisticsTask}` : "空闲待命"}</dd>
              </div>
            </div>
            <div className="pp-controls">
              <button
                type="button"
                className="pp-btn"
                aria-pressed={following}
                onClick={() => setFollowVehicle(following ? null : selected.vehicleId)}
              >
                {following ? "停止跟车" : "镜头跟车"}
              </button>
              <button
                type="button"
                className="pp-btn"
                onClick={() => {
                  clearSceneSelection();
                  setFollowVehicle(null);
                }}
              >
                清除选中
              </button>
            </div>
          </>
        ) : (
          <p className="pp-empty">在下方车队列表里选一辆车。</p>
        )}
      </section>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>车队</h3>
          <span>{vehicles.length} 辆 · 在途 {onRoad.length}</span>
        </div>
        {vehicles.length > 0 ? (
          <div className="pp-list">
            {vehicles.map((vehicle) => (
              <button
                key={vehicle.vehicleId}
                type="button"
                className="pp-item"
                aria-pressed={vehicle.vehicleId === selectedVehicleId}
                onClick={() => selectVehicleInScene(vehicle.vehicleId, { focus: true })}
              >
                <span className="pp-item-name">
                  {VEHICLE_LABELS[vehicle.type]} · {vehicle.vehicleId}
                </span>
                <span className="pp-item-note">
                  <span className="pp-badge" data-tone={badgeTone(vehicle.movementState)}>
                    {STATE_LABELS[vehicle.movementState]}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="pp-empty">当前没有车辆。</p>
        )}
      </section>
    </div>
  );
}
