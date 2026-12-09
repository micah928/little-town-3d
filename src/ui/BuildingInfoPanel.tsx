import type { ReactNode } from "react";
import { useSimulationStore } from "../render/store/useSimulationStore";
import { useTownStore } from "../render/store/useTownStore";
import { deriveHousingCapacity } from "../simulation/households/housing-capacity";
import { ZONE_LABELS } from "../world/config";
import { compoundTypeLabel } from "./compound/compound-stats";
import { ARCHETYPE_LABELS } from "./labels/archetype-labels";
import { UI_TERMS } from "./labels/bianjing-labels";
import { planFacadeColumns, planFacadeWindowCenters } from "../render/traditional-buildings/facade-structure";
import "./shell/panel-system.css";

const TYPE_LABELS: Record<string, string> = {
  house: "独立住宅",
  townhouse: "联排住宅",
  apartment: "公寓",
  shop: "商铺",
  office: "办公楼",
  school: "学校",
  civic_center: "社区中心",
  clinic: "诊所",
};

export { ARCHETYPE_LABELS } from "./labels/archetype-labels";

const ROOF_LABELS: Record<string, string> = {
  gable: "人字坡",
  overhang: "悬山",
  hip: "歇山",
  "lean-to": "棚顶遮檐",
};

const SIDE_LABELS = ["南 (+Z)", "东 (+X)", "北 (−Z)", "西 (−X)"];

const FLOOR_USE_LABELS: Record<string, string> = {
  shopfront: "店面",
  dining: "雅座",
  "private-room": "雅间",
  lookout: "望台",
  "guest-room": "客房",
  workshop: "作坊",
  hall: "厅堂",
  classroom: "讲堂",
  shrine: "佛殿",
};

/** 斗栱只用于楼店与客店上层（见 TIMBER_SYSTEM.bracketArchetypes）。 */
const BRACKET_ARCHETYPES = new Set(["restaurant", "inn"]);

/** Rooms are the enclosed volumes, so walls, screens and the paved court do not count. */
const ROOM_ROLES = new Set(["perimeter-wall", "screen-wall", "court"]);

export const PANEL_TYPE_SCALE = {
  title: 22,
  module: 18,
  metric: 28,
  body: 15,
  label: 14,
  note: 14,
  leading: 1.6,
} as const;

/** No text in this panel may go below this size at any desktop width. */
export const PANEL_MIN_TEXT_PX = 14;

export interface FacadePlan {
  bayCount: number;
  bayWidth: number;
  doorWidth: number;
  columns: number[];
  windowCenters: number[];
}

/** Same facade rules the renderer uses: bays first, then posts, then window bays. */
export function planPanelFacade(
  width: number,
  columnSpacing: number,
  storefrontEnabled: boolean,
): FacadePlan {
  const span = Math.max(1, width);
  const spacing = Math.max(0.6, columnSpacing);
  const bayCount = Math.max(2, Math.round(span / spacing));
  const bayWidth = span / bayCount;
  const doorWidth = storefrontEnabled ? span * 0.7 : Math.min(1.1, span * 0.32);
  const columns = planFacadeColumns(span, bayCount, doorWidth);
  const windowCenters = planFacadeWindowCenters(span, bayCount, columns, bayWidth * 0.62);
  return { bayCount, bayWidth, doorWidth, columns, windowCenters };
}

type MetricIcon = "storey" | "bay" | "area" | "people" | "courtyard";

interface MetricItem {
  icon: MetricIcon;
  label: string;
  value: string;
  unit: string;
  state: string;
}

/** Line-only glyphs; the text state beside each number carries the meaning, never colour alone. */
function MetricGlyph({ kind }: { kind: MetricIcon }) {
  const paths: Record<MetricIcon, ReactNode> = {
    storey: <path d="M4 19h16M6 19V9h12v10M6 14h12M9 9V5h6v4" />,
    bay: <path d="M4 19V7m16 12V7M4 9h16M9 19V9m6 10V9" />,
    area: <path d="M5 5h14v14H5zM9 5v14M5 11h14" />,
    people: <><circle cx="9" cy="9" r="3" /><path d="M4 19c0-3 2.2-5 5-5s5 2 5 5M16 7a3 3 0 0 1 0 6M15 14c3 0 5 2 5 5" /></>,
    courtyard: <path d="M4 20V8l8-4 8 4v12M8 20v-7h8v7M4 20h16" />,
  };
  return (
    <svg className="pp-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {paths[kind]}
    </svg>
  );
}

interface FacadeDiagramProps {
  width: number;
  floors: number;
  roofForm: string | undefined;
  roofLabel: string;
  storefront: boolean;
  plan: FacadePlan;
}

/** Schematic front elevation: bays, posts, openings and roof form, all from the shared facade plan. */
function FacadeDiagram({ width, floors, roofForm, roofLabel, storefront, plan }: FacadeDiagramProps) {
  const W = 320;
  const H = 140;
  const LEFT = 30;
  const RIGHT = 30;
  const GROUND = 118;
  const TOP = 16;
  const RIDGE = 30;
  const span = Math.max(1, width);
  const wallWidth = W - LEFT - RIGHT;
  const toX = (metres: number) => LEFT + ((metres + span / 2) / span) * wallWidth;
  const storey = Math.min(26, Math.max(16, (GROUND - TOP - RIDGE) / Math.max(1, floors)));
  const wallHeight = storey * Math.max(1, floors);
  const eaveY = GROUND - wallHeight;
  const ridgeY = eaveY - RIDGE;
  const doorPx = Math.min(wallWidth, Math.max(8, (plan.doorWidth / span) * wallWidth));
  const windowPx = Math.min(14, Math.max(6, (plan.bayWidth * 0.62 / span) * wallWidth));
  const doorHeight = storefront ? Math.max(10, storey - 2) : Math.min(24, Math.max(10, storey - 6));
  const roof = (() => {
    if (roofForm === "hip") {
      return (
        <path
          d={`M ${LEFT - 6} ${eaveY + 2} L ${LEFT + 38} ${ridgeY} L ${W - LEFT - 38} ${ridgeY} L ${W - LEFT + 6} ${eaveY + 2} Z`}
          className="pp-roof"
        />
      );
    }
    if (roofForm === "lean-to") {
      return <path d={`M ${LEFT - 8} ${eaveY + 4} L ${W - LEFT + 8} ${eaveY - 20} L ${W - LEFT + 8} ${eaveY - 12} L ${LEFT - 8} ${eaveY + 12} Z`} className="pp-roof" />;
    }
    const overhang = roofForm === "overhang" ? 12 : 6;
    return <path d={`M ${LEFT - overhang} ${eaveY + 2} L ${W / 2} ${ridgeY} L ${W - LEFT + overhang} ${eaveY + 2} Z`} className="pp-roof" />;
  })();
  const bayOpen = storefront ? (
    <rect x={LEFT} y={GROUND - storey} width={wallWidth} height={storey} className="pp-bay-open" />
  ) : null;
  return (
    <svg
      className="pp-elevation"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`${roofLabel}${floors}层正立面示意，${plan.bayCount}开间，${storefront ? "敞口店面" : "实墙门扇"}`}
    >
      <line x1="16" y1={GROUND} x2={W - 16} y2={GROUND} className="pp-ground" />
      <rect x={LEFT} y={eaveY} width={wallWidth} height={wallHeight} className="pp-wall" />
      {bayOpen}
      {Array.from({ length: Math.max(0, floors - 1) }, (_, index) => {
        const levelY = GROUND - (index + 1) * storey;
        return <line key={`level-${index}`} x1={LEFT} y1={levelY} x2={W - LEFT} y2={levelY} className="pp-beam" />;
      })}
      {roof}
      <line x1={LEFT} y1={eaveY + 1} x2={W - LEFT} y2={eaveY + 1} className="pp-eave" />
      {Array.from({ length: Math.max(0, floors - 1) }, (_, index) => {
        const floor = index + 2;
        const sillY = GROUND - (floor - 1) * storey + storey * 0.28;
        return plan.windowCenters.map((center, windowIndex) => (
          <rect
            key={`window-${floor}-${windowIndex}`}
            x={toX(center) - windowPx / 2}
            y={sillY}
            width={windowPx}
            height={storey * 0.44}
            className="pp-window"
          />
        ));
      })}
      <rect
        x={W / 2 - doorPx / 2}
        y={GROUND - doorHeight}
        width={doorPx}
        height={doorHeight}
        className="pp-door"
      />
      {plan.columns.map((x) => (
        <g key={`column-${x}`}>
          <rect x={toX(x) - 1.2} y={eaveY} width="2.4" height={wallHeight} className="pp-column" />
          <rect x={toX(x) - 2.8} y={GROUND - 3} width="5.6" height="3" className="pp-plinth" />
        </g>
      ))}
    </svg>
  );
}

function RowList({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="pp-rows">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function BuildingInfoPanel() {
  const selectedId = useTownStore((s) => s.selectedBuildingId);
  const world = useTownStore((s) => s.world);
  const clearSelection = useTownStore((s) => s.selectBuilding);
  const snapshot = useSimulationStore((s) => s.snapshot);

  const building = selectedId ? world.buildings.find((item) => item.id === selectedId) : undefined;
  if (!building) {
    return (
      <section className="panel pp-panel" aria-label="屋宇详录">
        <h2 className="panel-title">屋宇详录</h2>
        <p className="pp-empty">点击场景中的建筑查看详情</p>
      </section>
    );
  }

  const parcel = world.parcels.find((item) => item.id === building.parcelId);
  const block = world.blocks.find((item) => item.id === building.blockId);
  const historic = building.historical;
  const shop = world.shops?.find((item) => item.buildingId === building.id);
  const business = snapshot?.businessStats.find((item) => item.buildingId === building.id);
  const stats = useSimulationStore.getState().simulation?.engine.buildingStatsFor(building.id);
  const housing = deriveHousingCapacity(building);
  const plan = historic
    ? planPanelFacade(building.width, historic.structure.columnSpacing, historic.facade.storefrontEnabled)
    : null;
  const typeLabel = historic
    ? ARCHETYPE_LABELS[historic.archetype] ?? historic.archetype
    : TYPE_LABELS[building.type] ?? building.type;
  const roofForm = historic?.roof.form;
  const roofLabel = roofForm ? ROOF_LABELS[roofForm] ?? roofForm : building.roofType === "gabled" ? "坡屋顶" : "平屋顶";
  const compound = historic?.compound;
  const roomCount = compound ? compound.parts.filter((part) => !ROOM_ROLES.has(part.role)).length : 0;
  const subtitle = [
    typeLabel,
    shop ? `${shop.board}（${shop.mark}）` : compound ? compoundTypeLabel(compound.type) : null,
    business?.statusLabel ?? null,
    historic?.riverfront ? "临河" : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");

  const fourth: MetricItem = housing.residentialEnabled
    ? {
        icon: "people",
        label: "宅院",
        value: String(housing.maxResidents),
        unit: "人",
        state: `${housing.householdCapacity} 户 · 可居住`,
      }
    : compound
      ? {
          icon: "courtyard",
          label: "院落",
          value: String(roomCount),
          unit: "间",
          state: `${compoundTypeLabel(compound.type)} · ${compound.parts.length} 部件`,
        }
      : stats
        ? {
            icon: "people",
            label: "在场",
            value: String(stats.residentIds.length),
            unit: "人",
            state: `${stats.occupied ? "有人" : "无人"} · 计划 ${stats.plannedPeople} 人`,
          }
        : {
            icon: "area",
            label: "地块",
            value: parcel ? parcel.area.toFixed(0) : "—",
            unit: "m²",
            state: parcel?.id ?? "—",
          };

  const metrics: MetricItem[] = [
    { icon: "storey", label: "层数", value: String(building.floors), unit: "层", state: `通高 ${building.height.toFixed(1)} m` },
    {
      icon: "bay",
      label: "面阔",
      value: building.width.toFixed(1),
      unit: "m",
      state: historic ? `${plan?.bayCount ?? 0} 开间 · 柱距 ${historic.structure.columnSpacing.toFixed(1)} m` : "现代体量",
    },
    {
      icon: "area",
      label: "占地",
      value: building.footprintArea.toFixed(0),
      unit: "m²",
      state: parcel ? `地块 ${parcel.area.toFixed(0)} m²` : "—",
    },
    fourth,
  ];

  const lifeRows: Array<[string, string]> = [];
  if (housing.residentialEnabled) {
    lifeRows.push(["住宅容量", `${housing.maxResidents} 人 · ${housing.householdCapacity} 户`]);
  }
  if (compound) {
    lifeRows.push(["院落形制", `${compoundTypeLabel(compound.type)} · ${compound.parts.length} 部件`]);
    lifeRows.push(["院落房间", `${roomCount} 间`]);
  }
  if (stats) {
    lifeRows.push(["当前在场", `${stats.occupied ? "有人" : "无人"}（${stats.residentIds.length} 人）`]);
    lifeRows.push(["在岗人数", `${stats.onDutyCount} / ${stats.staffCount}`]);
  }
  if (historic?.floorUses?.length) {
    lifeRows.push([
      "楼层用途",
      historic.floorUses
        .map((floor) => `${floor.level} ${FLOOR_USE_LABELS[floor.use] ?? floor.use}${floor.seats > 0 ? ` ${floor.seats} 座` : ""}`)
        .join(" · "),
    ]);
  }
  if (lifeRows.length === 0) {
    lifeRows.push(["宅院", "非居住建筑 · 无人口登记"]);
  }

  const structureRows: Array<[string, string]> = [
    ["ID", building.id],
    ["类型", typeLabel],
    ["功能区", ZONE_LABELS[building.zone] ?? building.zone],
    ["街区", block?.id ?? "—"],
    ["地块", parcel ? `${parcel.id} · ${parcel.area.toFixed(0)} m²` : "—"],
  ];
  if (historic) {
    structureRows.push(
      ["结构", historic.structure.material],
      ["瓦作", historic.roof.tileStyle],
      ["院落", historic.courtyard ? "有后院" : "无后院"],
    );
  }

  const detailRows: Array<[string, string]> = [];
  if (stats) {
    detailRows.push(["计划活动", `${stats.plannedPeople} 人`]);
    detailRows.push(["员工数", `${stats.staffCount} 人`]);
  }
  if (business) {
    detailRows.push([UI_TERMS.businessState, `${business.statusLabel} · 在岗 ${business.onDutyCount}/${business.staffCount}`]);
  }
  if (compound) {
    detailRows.push([UI_TERMS.builtArea, `${(compound.metadata.coverageRatio * 100).toFixed(1)}%`]);
    detailRows.push(["院内开敞", `${(compound.metadata.openSpaceRatio * 100).toFixed(1)}%`]);
  }
  if (historic) {
    if (historic.galleryDepth) detailRows.push(["临河挑台", `${historic.galleryDepth.toFixed(2)} m`]);
    detailRows.push(["临街面", SIDE_LABELS[historic.frontageSide] ?? "—"]);
    if (historic.riverfront) detailRows.push(["临河", "是"]);
    if (historic.bridgehead) detailRows.push(["桥头", "是"]);
  }

  return (
    <section className="panel pp-panel" aria-label="屋宇详录">
      <h2 className="panel-title">屋宇详录</h2>
      <button type="button" className="pp-close" onClick={() => clearSelection(null)} aria-label="关闭建筑详情">
        ×
      </button>
      <p className="pp-subtitle">{subtitle}</p>

      <dl className="pp-metrics">
        {metrics.map((metric) => (
          <div key={metric.label}>
            <dt>
              <MetricGlyph kind={metric.icon} />
              {metric.label}
            </dt>
            <dd>
              <b>{metric.value}</b>
              {metric.unit ? <span className="pp-unit">{metric.unit}</span> : null}
              <span className="pp-state">{metric.state}</span>
            </dd>
          </div>
        ))}
      </dl>

      {historic && plan ? (
        <section className="pp-module" aria-label="立面示意">
          <div className="pp-module-head">
            <h3>立面示意</h3>
            <span>{plan.bayCount} 开间 · {historic.facade.storefrontEnabled ? "敞口店面" : "实墙门扇"} · 示意</span>
          </div>
          <FacadeDiagram
            width={building.width}
            floors={building.floors}
            roofForm={roofForm}
            roofLabel={roofLabel}
            storefront={historic.facade.storefrontEnabled}
            plan={plan}
          />
          <p className="pp-facade-note">
            {plan.bayCount} 开间 · 柱距 {historic.structure.columnSpacing.toFixed(1)} m · 门洞 {plan.doorWidth.toFixed(1)} m（非等比）
          </p>
        </section>
      ) : null}

      <section className="pp-module" aria-label="形制">
        <div className="pp-module-head">
          <h3>形制</h3>
          <span>{building.floors} 层 · {building.height.toFixed(1)} m</span>
        </div>
        <RowList
          rows={historic
            ? [
                ["屋顶形式", `${roofLabel} · 坡度 ${historic.roof.pitch.toFixed(2)}`],
                ["体量", `面阔 ${building.width.toFixed(2)} m × 进深 ${building.depth.toFixed(2)} m`],
                ["瓦作与木构", `${historic.roof.tileStyle} · ${historic.structure.material}`],
                ["出檐", `${historic.roof.eavesDepth.toFixed(2)} m`],
              ]
            : [
                ["屋顶", roofLabel],
                ["体量", `面阔 ${building.width.toFixed(1)} m × 进深 ${building.depth.toFixed(1)} m`],
                ["层高", `${(building.height / Math.max(1, building.floors)).toFixed(1)} m`],
              ]}
        />
      </section>

      {historic && plan ? (
        <section className="pp-module" aria-label="构件">
          <div className="pp-module-head">
            <h3>构件</h3>
            <span>{plan.columns.length} 根檐柱</span>
          </div>
          <RowList
            rows={[
              ["柱网", `${plan.bayCount} 开间 · 柱距 ${historic.structure.columnSpacing.toFixed(1)} m`],
              [
                "门窗做法",
                `${historic.facade.storefrontEnabled ? "敞口店面" : "实墙门扇"} · 门洞 ${plan.doorWidth.toFixed(1)} m · 上层每层 ${plan.windowCenters.length} 樘窗`,
              ],
              ["斗栱", BRACKET_ARCHETYPES.has(historic.archetype) ? "上层设斗栱" : "不设斗栱（民居与商铺不作斗栱）"],
            ]}
          />
          <p className="pp-footnote">斗栱形制为艺术化复原假设。</p>
        </section>
      ) : null}

      <section className="pp-module" aria-label="宅院与人口">
        <div className="pp-module-head">
          <h3>宅院与人口</h3>
          <span>{housing.residentialEnabled ? "可居住" : "非居住"}</span>
        </div>
        <RowList rows={lifeRows} />
      </section>

      <details className="pp-details">
        <summary>结构与场地<span className="pp-detail-count">{structureRows.length} 项</span></summary>
        <RowList rows={structureRows} />
      </details>
      {detailRows.length > 0 ? (
        <details className="pp-details">
          <summary>细目与场地<span className="pp-detail-count">{detailRows.length} 项</span></summary>
          <RowList rows={detailRows} />
        </details>
      ) : null}
    </section>
  );
}
