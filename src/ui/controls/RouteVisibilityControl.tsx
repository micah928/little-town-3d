import { usePedestrianUiStore, type PedestrianDebugLayers } from "../stores/pedestrian-ui-store";

const DEBUG_LAYER_LABELS: Array<{ key: keyof PedestrianDebugLayers; label: string }> = [
  { key: "walkNetwork", label: "步行网络" },
  { key: "entrances", label: "建筑入口" },
  { key: "paths", label: "路线" },
];

/** Route visibility and the pedestrian debug layers; all state lives in the store. */
export function RouteVisibilityControl() {
  const routeVisible = usePedestrianUiStore((s) => s.routeVisible);
  const debugLayers = usePedestrianUiStore((s) => s.debugLayers);
  const toggleRouteVisible = usePedestrianUiStore((s) => s.toggleRouteVisible);
  const toggleDebugLayer = usePedestrianUiStore((s) => s.toggleDebugLayer);

  return (
    <div className="panel">
      <h2 className="panel-title">行迹与舆图</h2>
      <label className="toggle-row">
        <span>路线显示（选中居民）</span>
        <input type="checkbox" checked={routeVisible} onChange={toggleRouteVisible} />
      </label>
      <h3 className="panel-subtitle">调试图层</h3>
      <div className="layer-grid">
        {DEBUG_LAYER_LABELS.map(({ key, label }) => (
          <label key={key} className="layer-toggle">
            <input
              type="checkbox"
              checked={debugLayers[key]}
              onChange={() => toggleDebugLayer(key)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <p className="panel-note">调试图层只影响渲染，不改变模拟数据。</p>
    </div>
  );
}
