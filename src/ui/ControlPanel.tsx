import { useTownStore, type LayerKey } from "../render/store/useTownStore";
import { CAMERA_PRESETS } from "../render/camera/camera-presets";
import { hanNumber } from "./labels/bianjing-labels";

const LAYER_LABELS: Record<LayerKey, string> = {
  roads: "道路",
  buildings: "建筑",
  green: "绿地",
  blocks: "街区",
  parcels: "地块",
  zones: "功能区",
  grid: "网格",
  river: "河道",
  bridges: "桥梁",
  shops: "店铺",
  compounds: "组团",
  frontage: "临河面",
};

export function ControlPanel() {
  const config = useTownStore((s) => s.config);
  const world = useTownStore((s) => s.world);
  const layers = useTownStore((s) => s.layers);
  const preset = useTownStore((s) => s.cameraPreset);
  const regenerate = useTownStore((s) => s.regenerate);
  const toggleLayer = useTownStore((s) => s.toggleLayer);
  const boats = world.props.filter((p) => p.kind === "boat").length;
  const shot = CAMERA_PRESETS.find((entry) => entry.id === preset);

  return (
    <div className="panel control-panel">
      <h2 className="panel-title">营造规制</h2>

      <p className="panel-note">汴京汴河 · 一卷之内，坊市、舟楫与岁时皆由此生。</p>

      <p className="panel-note">
        当前机位：{shot ? `${shot.stem} · ${shot.title}` : "甲 · 东京全图"}　十二景见下方「览胜图」。
      </p>

      <label className="field">
        <span>城郭种子</span>
        <input
          type="text"
          value={config.seed}
          onChange={(e) => regenerate({ seed: e.target.value })}
        />
      </label>

      <label className="field">
        <span>东西广 (m)</span>
        <input
          type="number"
          value={config.width}
          min={120}
          max={500}
          step={20}
          onChange={(e) => regenerate({ width: Number(e.target.value) })}
        />
      </label>

      <label className="field">
        <span>南北袤 (m)</span>
        <input
          type="number"
          value={config.depth}
          min={120}
          max={500}
          step={20}
          onChange={(e) => regenerate({ depth: Number(e.target.value) })}
        />
      </label>

      <label className="field">
        <span>屋宇疏密</span>
        <input
          type="range"
          value={config.buildingDensity}
          min={0.2}
          max={1}
          step={0.05}
          onChange={(e) => regenerate({ buildingDensity: Number(e.target.value) })}
        />
        <span className="field-value">{config.buildingDensity.toFixed(2)}</span>
      </label>

      <label className="field">
        <span>园圃疏密</span>
        <input
          type="range"
          value={config.greenDensity}
          min={0.1}
          max={1}
          step={0.05}
          onChange={(e) => regenerate({ greenDensity: Number(e.target.value) })}
        />
        <span className="field-value">{config.greenDensity.toFixed(2)}</span>
      </label>

      <label className="field">
        <span>园林之设</span>
        <input
          type="range"
          value={config.parkChance}
          min={0}
          max={0.5}
          step={0.02}
          onChange={(e) => regenerate({ parkChance: Number(e.target.value) })}
        />
        <span className="field-value">{config.parkChance.toFixed(2)}</span>
      </label>

      <div className="divider" />

      <h3 className="panel-subtitle">舆图图层</h3>
      <div className="layer-grid">
        {(Object.keys(LAYER_LABELS) as LayerKey[])
          .map((key) => (
            <label key={key} className="layer-toggle">
              <input type="checkbox" checked={layers[key]} onChange={() => toggleLayer(key)} />
              <span>{LAYER_LABELS[key]}</span>
            </label>
          ))}
      </div>

      <div className="divider" />

      <div className="stats">
        <div>坊巷 <b>{hanNumber(world.blocks.length)}</b></div>
        <div>屋宇 <b>{hanNumber(world.buildings.length)}</b></div>
        <div>基址 <b>{hanNumber(world.parcels.length)}</b></div>
        <div>园圃 <b>{hanNumber(world.greenSpaces.length)}</b></div>
        <div>林木 <b>{hanNumber(world.props.filter((p) => p.kind === "tree").length)}</b></div>
        <div>街具 <b>{hanNumber(world.props.filter((p) => p.kind !== "tree" && p.kind !== "boat").length)}</b></div>
        <div>桥梁 <b>{hanNumber(world.bridges?.length ?? 0)}</b></div>
        <div>铺户 <b>{hanNumber(world.shops?.length ?? 0)}</b></div>
        <div>津渡 <b>{hanNumber(world.docks?.length ?? 0)}</b></div>
        <div>舟船 <b>{hanNumber(boats)}</b></div>
        <div>院落 <b>{hanNumber(world.buildings.filter((b) => b.historical?.compound).length)}</b></div>
      </div>
    </div>
  );
}
