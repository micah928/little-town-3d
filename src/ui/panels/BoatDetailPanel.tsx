import type { BoatNavigationState, BoatTransform } from "../../simulation/boats/boat-types";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { BOAT_LABELS } from "../../world/boats/boat-presets";
import { useTransportUiStore } from "../stores/transport-ui-store";
import { clearSceneSelection, selectBoatInScene } from "../shell/scene-selection";
import { formatNumber, useTransportPoll } from "./TransportPanel";

const STATE_LABELS: Record<BoatNavigationState, string> = {
  anchored: "锚泊",
  waiting: "等待",
  loading: "装货",
  ready: "待发",
  departing: "离泊",
  sailing: "航行",
  approaching: "进港",
  docking: "靠泊",
  unloading: "卸货",
  blocked: "受阻",
  arrived: "抵岸",
};

const STATE_TONES: Record<BoatNavigationState, string> = {
  anchored: "idle",
  waiting: "pending",
  loading: "pending",
  ready: "pending",
  departing: "moving",
  sailing: "moving",
  approaching: "moving",
  docking: "moving",
  unloading: "pending",
  blocked: "blocked",
  arrived: "arrived",
};

const MAST_LABELS: Record<BoatTransform["mast"]["state"], string> = {
  raised: "立桅",
  lowering: "落桅中",
  lowered: "桅杆落下",
  raising: "升桅中",
};

const UNDER_WAY: ReadonlySet<BoatNavigationState> = new Set<BoatNavigationState>([
  "departing",
  "sailing",
  "approaching",
  "docking",
]);

/** Selected boat detail plus the whole fleet list, refreshed at 2 Hz. */
export function BoatDetailPanel() {
  const boats = useTransportPoll<BoatTransform[]>(
    () => useSimulationStore.getState().simulation?.engine.boatTransforms() ?? [],
  );
  const selectedBoatId = useTransportUiStore((state) => state.selectedBoatId);
  const followBoatId = useTransportUiStore((state) => state.followBoatId);
  const setFollowBoat = useTransportUiStore((state) => state.setFollowBoat);

  const selected = boats.find((boat) => boat.boatId === selectedBoatId) ?? null;
  const following = selected !== null && followBoatId === selected.boatId;
  const underWay = boats.filter((boat) => UNDER_WAY.has(boat.navigationState));
  const lowered = boats.filter((boat) => boat.mast.state === "lowered");
  const cargoTotal = boats.reduce((sum, boat) => sum + boat.cargo, 0);
  const capacityTotal = boats.reduce((sum, boat) => sum + boat.capacity, 0);
  const loadRatio = capacityTotal > 0 ? Math.min(1, cargoTotal / capacityTotal) : 0;

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">舟船详情</h2>
      <p className="pp-subtitle">
        {selected
          ? `选中 ${BOAT_LABELS[selected.type]} · ${selected.boatId}${following ? " · 镜头跟随中" : ""}`
          : "未选中舟船 · 下方船队任一行为一船"}
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M3 11.5h12l-2 3H5l-2-3z" />
              <path d="M9 4v6M9 4.6l3.2 5.4" />
            </svg>
            船队
          </dt>
          <dd>
            <b>{boats.length}</b>
            <span className="pp-unit">艘</span>
            <span className="pp-state">在航 {underWay.length} 艘</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 13.5c2.5-2 5-2 7.5 0s4.5 1.5 5.5 .8" />
              <path d="M3 8.5h11" />
            </svg>
            在航
          </dt>
          <dd>
            <b>{underWay.length}</b>
            <span className="pp-unit">艘</span>
            <span className="pp-state">落桅 {lowered.length} 艘</span>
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
            <b>{formatNumber(cargoTotal, 0)}</b>
            <span className="pp-unit">/ {formatNumber(capacityTotal, 0)}</span>
            <span className="pp-state">满载 {Math.round(loadRatio * 100)}%</span>
          </dd>
        </div>
      </dl>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>选中舟船</h3>
          <span>{selected ? selected.boatId : "未选中"}</span>
        </div>
        {selected ? (
          <>
            <div className="pp-rows">
              <div>
                <dt>编号</dt>
                <dd>{selected.boatId}</dd>
              </div>
              <div>
                <dt>类型</dt>
                <dd>{BOAT_LABELS[selected.type]}</dd>
              </div>
              <div>
                <dt>状态</dt>
                <dd>
                  <span className="pp-badge" data-tone={STATE_TONES[selected.navigationState]}>
                    {STATE_LABELS[selected.navigationState]}
                  </span>
                </dd>
              </div>
              <div>
                <dt>桅杆</dt>
                <dd>
                  <progress
                    className="pp-bar"
                    value={Math.round(selected.mast.extension * 100)}
                    max={100}
                  />
                  <span className="pp-formula">
                    <b>{MAST_LABELS[selected.mast.state]}</b>
                    <i>·</i>
                    <b>{Math.round(selected.mast.extension * 100)}%</b>
                  </span>
                </dd>
              </div>
              <div>
                <dt>桅高</dt>
                <dd>{formatNumber(selected.mast.height, 2)} m</dd>
              </div>
              <div>
                <dt>航速</dt>
                <dd>{formatNumber(selected.speed, 2)} m/s</dd>
              </div>
              <div>
                <dt>航向</dt>
                <dd>{formatNumber((selected.heading * 180) / Math.PI, 0)}°</dd>
              </div>
              <div>
                <dt>载货</dt>
                <dd>
                  {formatNumber(selected.cargo, 0)} / {selected.capacity}
                </dd>
              </div>
              <div>
                <dt>船员</dt>
                <dd>{selected.crew} 人</dd>
              </div>
              <div>
                <dt>船位</dt>
                <dd>
                  {formatNumber(selected.position.x, 1)}, {formatNumber(selected.position.z, 1)}
                </dd>
              </div>
              <div>
                <dt>航线</dt>
                <dd>{selected.hasRoute ? "执行航次" : "停泊待命"}</dd>
              </div>
            </div>
            <div className="pp-controls">
              <button
                type="button"
                className="pp-btn"
                aria-pressed={following}
                onClick={() => setFollowBoat(following ? null : selected.boatId)}
              >
                {following ? "停止跟船" : "镜头跟船"}
              </button>
              <button
                type="button"
                className="pp-btn"
                onClick={() => {
                  clearSceneSelection();
                  setFollowBoat(null);
                }}
              >
                清除选中
              </button>
            </div>
          </>
        ) : (
          <p className="pp-empty">在下方船队列表里选一艘船。</p>
        )}
      </section>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>船队</h3>
          <span>{boats.length} 艘 · 在航 {underWay.length}</span>
        </div>
        {boats.length > 0 ? (
          <div className="pp-list">
            {boats.map((boat) => (
              <button
                key={boat.boatId}
                type="button"
                className="pp-item"
                aria-pressed={boat.boatId === selectedBoatId}
                onClick={() => selectBoatInScene(boat.boatId, { focus: true })}
              >
                <span className="pp-item-name">
                  {BOAT_LABELS[boat.type]} · {boat.boatId}
                </span>
                <span className="pp-item-note">
                  <span className="pp-badge" data-tone={STATE_TONES[boat.navigationState]}>
                    {STATE_LABELS[boat.navigationState]}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="pp-empty">当前没有船舶。</p>
        )}
      </section>
    </div>
  );
}
