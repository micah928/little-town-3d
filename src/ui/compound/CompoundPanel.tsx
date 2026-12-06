import { useMemo } from "react";
import { useTownStore } from "../../render/store/useTownStore";
import { useCompoundUiStore } from "../stores/compound-ui-store";
import {
  compoundRoleLabel,
  compoundTypeLabel,
  computeCompoundStats,
  type CompoundStats,
} from "./compound-stats";
import { UI_TERMS } from "../labels/bianjing-labels";

const metres = (value: number): string => `${value.toFixed(1)} m`;
const squareMetres = (value: number): string => `${Math.round(value).toLocaleString("zh-CN")} m²`;
const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;

/**
 * Compound debug panel: what the walled groups actually cover, how much of it
 * stays open, and how continuous the river frontage reads. Numbers come from
 * world data only, so the panel never disagrees with the model.
 */
export function CompoundPanel() {
  const world = useTownStore((state) => state.world);
  const showCompounds = useTownStore((state) => state.layers.compounds);
  const showFrontage = useTownStore((state) => state.layers.frontage);
  const toggleLayer = useTownStore((state) => state.toggleLayer);
  const showBounds = useCompoundUiStore((state) => state.showBounds);
  const showCourtyards = useCompoundUiStore((state) => state.showCourtyards);
  const showEntrances = useCompoundUiStore((state) => state.showEntrances);
  const showPaths = useCompoundUiStore((state) => state.showPaths);
  const toggle = useCompoundUiStore((state) => state.toggle);

  const stats: CompoundStats = useMemo(() => computeCompoundStats(world), [world]);
  if (stats.compounds === 0 && !stats.frontage) return null;

  return (
    <div className="panel">
      <h2 className="panel-title">里坊与临河</h2>

      <div className="layer-grid">
        <label className="layer-toggle">
          <input type="checkbox" checked={showCompounds} onChange={() => toggleLayer("compounds")} />
          <span>组团图层</span>
        </label>
        <label className="layer-toggle">
          <input type="checkbox" checked={showFrontage} onChange={() => toggleLayer("frontage")} />
          <span>临河界面</span>
        </label>
        <label className="layer-toggle">
          <input type="checkbox" checked={showBounds} onChange={() => toggle("bounds")} />
          <span>占地轮廓</span>
        </label>
        <label className="layer-toggle">
          <input type="checkbox" checked={showCourtyards} onChange={() => toggle("courtyards")} />
          <span>院落</span>
        </label>
        <label className="layer-toggle">
          <input type="checkbox" checked={showEntrances} onChange={() => toggle("entrances")} />
          <span>入口</span>
        </label>
        <label className="layer-toggle">
          <input type="checkbox" checked={showPaths} onChange={() => toggle("paths")} />
          <span>院内路径</span>
        </label>
      </div>

      <div className="divider" />

      <div className="stats">
        <div>组团 <b>{stats.compounds}</b></div>
        <div>地块 <b>{squareMetres(stats.lotArea)}</b></div>
        <div>占地 <b>{squareMetres(stats.footprintArea)}</b></div>
        <div>{UI_TERMS.builtArea} <b>{percent(stats.coverageRatio)}</b></div>
        <div>院内开敞 <b>{percent(stats.openSpaceRatio)}</b></div>
        <div>入口 <b>{stats.entrances}</b></div>
        <div>院内路径 <b>{metres(stats.pathLength)}</b></div>
      </div>

      {stats.types.length > 0 && (
        <>
          <h3 className="panel-subtitle">建筑类型</h3>
          <div className="stats">
            {stats.types.map((row) => (
              <div key={row.type}>
                {compoundTypeLabel(row.type)} <b>{row.count}</b> · 占地 {squareMetres(row.footprintArea)}
              </div>
            ))}
          </div>
        </>
      )}

      {stats.rooms.length > 0 && (
        <>
          <h3 className="panel-subtitle">房间构成</h3>
          <div className="stats">
            {stats.rooms.map((row) => (
              <div key={row.role}>
                {compoundRoleLabel(row.role)} <b>{row.count}</b>
              </div>
            ))}
          </div>
        </>
      )}

      {stats.frontage && (
        <>
          <h3 className="panel-subtitle">滨河连续性</h3>
          <div className="stats">
            <div>可用岸线 <b>{metres(stats.frontage.availableLength)}</b></div>
            <div>占用 <b>{metres(stats.frontage.occupiedLength)}</b></div>
            <div>经营临河 <b>{metres(stats.frontage.activeCommercialLength)}</b></div>
            <div>合法开敞 <b>{metres(stats.frontage.openSpaceLength)}</b></div>
            <div>断口 <b>{stats.frontage.gapCount}</b> 段 {metres(stats.frontage.gapLength)}</div>
            <div>连续性 <b>{percent(stats.frontage.continuityRatio)}</b></div>
            <div>经营比例 <b>{percent(stats.frontage.activeCommercialRatio)}</b></div>
          </div>
        </>
      )}
    </div>
  );
}
