import { formatNumber, useTransportSummary } from "./TransportPanel";

function clampSpan(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Right-of-way counters and the per-bridge opening log. */
export function TrafficStatisticsPanel() {
  const summary = useTransportSummary();

  if (!summary) {
    return (
      <div className="panel pp-panel" data-pp-frame="record">
        <h2 className="panel-title">衢路统计</h2>
        <p className="pp-subtitle">读取中</p>
        <p className="pp-empty">模拟准备中…</p>
      </div>
    );
  }

  const traffic = summary.traffic;
  const bridges = summary.bridges;
  const bridgeCount = bridges.length;

  return (
    <div className="panel pp-panel" data-pp-frame="record">
      <h2 className="panel-title">衢路统计</h2>
      <p className="pp-subtitle">
        窄路 {traffic.narrowEdges} 段 · 桥 {bridgeCount} 座 · 受阻车辆 {traffic.blockedVehicles} 辆
      </p>
      <dl className="pp-metrics">
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M6 3v12M12 3v12" />
              <path d="M6 9h6" />
            </svg>
            窄路占用
          </dt>
          <dd>
            <b>{traffic.narrowClaims}</b>
            <span className="pp-unit">次</span>
            <span className="pp-state">窄路 {traffic.narrowEdges} 段 · 一车一段</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M4 3h10M4 15h10" />
              <path d="M4 3l5 6 5-6M4 15l5-6 5 6" />
            </svg>
            窄路等待
          </dt>
          <dd>
            <b>{traffic.narrowWaits}</b>
            <span className="pp-unit">次</span>
            <span className="pp-state">占用未散时的排队计数</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M3.5 14V9M9 14V4.5M14.5 14V7" />
              <path d="M2.5 14h13" />
            </svg>
            让行行人
          </dt>
          <dd>
            <b>{traffic.pedestrianYields}</b>
            <span className="pp-unit">次</span>
            <span className="pp-state">路口预约 {traffic.intersectionReservations} 次</span>
          </dd>
        </div>
        <div>
          <dt>
            <svg className="pp-glyph" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2.5 12.5h13" />
              <path d="M4.5 12.5a4.5 4.5 0 019 0" />
              <path d="M9 4v2" />
            </svg>
            桥前等待
          </dt>
          <dd>
            <b>{traffic.bridgeWaiting}</b>
            <span className="pp-unit">次</span>
            <span className="pp-state">单桥单船预约，等净空者计数</span>
          </dd>
        </div>
      </dl>
      <section className="pp-module">
        <div className="pp-module-head">
          <h3>桥孔与通航</h3>
          <span>{bridgeCount} 座 · 过桥合计 {bridges.reduce((sum, bridge) => sum + bridge.crossings, 0)} 次</span>
        </div>
        {bridgeCount > 0 ? (
          bridges.map((bridge) => {
            const span = clampSpan(bridge.openingWidth * 4, 24, 132);
            const rise = clampSpan(bridge.openingHeight * 5, 8, 30);
            return (
              <div key={bridge.bridgeId} className="pp-block">
                <div className="pp-block-head">
                  {bridge.name}
                  <span>占桥 {bridge.holder ?? "空闲"}</span>
                </div>
                <svg
                  className="pp-figure"
                  viewBox="0 0 180 44"
                  role="img"
                  aria-label={`${bridge.name} 桥孔 ${formatNumber(bridge.openingWidth, 1)} 乘 ${formatNumber(bridge.openingHeight, 1)} 米`}
                >
                  <line className="pp-sk-rise" x1="4" y1="6" x2="176" y2="6" />
                  <line className="pp-sk-deck" x1="4" y1="11" x2="176" y2="11" />
                  <rect
                    className="pp-sk-fill"
                    x={(180 - span) / 2}
                    y="11"
                    width={span}
                    height={rise}
                  />
                  <line className="pp-sk-rise" x1="4" y1="41" x2="176" y2="41" />
                </svg>
                <div className="pp-rows">
                  <div>
                    <dt>桥面高程</dt>
                    <dd>{formatNumber(bridge.deckCrownY, 1)} m</dd>
                  </div>
                  <div>
                    <dt>桥下净空面</dt>
                    <dd>{formatNumber(bridge.deckUndersideY, 1)} m</dd>
                  </div>
                  <div>
                    <dt>通航净空</dt>
                    <dd>
                      {formatNumber(bridge.openingWidth, 1)} × {formatNumber(bridge.openingHeight, 1)} m
                    </dd>
                  </div>
                  <div>
                    <dt>过桥</dt>
                    <dd>{bridge.crossings} 次</dd>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <p className="pp-empty">当前风格没有虹桥或平桥。</p>
        )}
        <ul className="pp-missing">
          <li>
            MISSING_BRIDGE_DATA：数据层只给全局窄路等待 {traffic.narrowWaits} 次与让行 {traffic.pedestrianYields} 次，没有逐桥的等待/让行计数，故本面板不按桥拆分这两项。
          </li>
        </ul>
      </section>
    </div>
  );
}
