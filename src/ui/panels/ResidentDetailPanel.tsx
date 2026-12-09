import { useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import { MINUTES_PER_DAY, formatMinuteOfDay } from "../../simulation/clock/clock-types";
import {
  RELATION_LABELS,
  type RelationToHead,
} from "../../simulation/households/household-types";
import { ACTIVITY_TINT } from "./ActivitySummaryPanel";
import { focusBuilding } from "../stores/resident-ui-store";
import { UI_TERMS } from "../labels/bianjing-labels";
import { shichenForMinute } from "../time/shichen";
import { LazyDetails } from "./LazyDetails";

export const RESIDENT_PANEL_TITLE = "人物行状";

const LIFE_STAGE_LABELS: Record<string, string> = {
  child: "儿童",
  adult: "成年",
  elder: "老年",
};

const TRAVEL_LABELS: Record<string, string> = {
  "not-required": "无需出行",
  "pending-navigation": "待出行",
  arrived: "已到达",
};

/** What 任务书 4.3 asks for that the simulation does not record. */
export const MISSING_RESIDENT_DATA: readonly string[] = [
  "同行 / 结伴人数（只有同户亲属关系，且不含本人）",
  "收入与身家（经济账只记到户与商铺）",
  "情绪、满意与体力",
  "所在建筑内的具体房间与朝向",
];

export type ResidentGlyphKind = "age" | "duty" | "route" | "kin";

export interface ResidentMetric {
  label: string;
  value: string;
  unit: string;
  state: string;
  glyph: ResidentGlyphKind;
}

export interface ResidentMetricSource {
  age: number;
  lifeStage: string;
  occupationName: string;
  workplaceName?: string;
  onDuty?: { present: number; staff: number };
  pathRemaining?: number;
  pathLength?: number;
  travelState: string;
  destinationLabel: string;
  familyCount: number;
}

const pct = (part: number, whole: number): string =>
  whole > 0 ? Math.round((part / whole) * 100) + "%" : "—";

/** Four big numbers: age, presence (or destination), route progress, household size. */
export function buildResidentMetrics(source: ResidentMetricSource): ResidentMetric[] {
  const stage = LIFE_STAGE_LABELS[source.lifeStage] ?? source.lifeStage;
  const onDuty = source.onDuty;
  const presence: ResidentMetric = onDuty
    ? {
        label: "在岗",
        value: String(onDuty.present),
        unit: "人",
        state: `${source.workplaceName ?? "工坊"} · 编制 ${onDuty.staff} 人`,
        glyph: "duty",
      }
    : {
        label: "在岗",
        value: "—",
        unit: "",
        state: `无工坊登记 · 去向 ${source.destinationLabel}`,
        glyph: "duty",
      };
  const remaining = source.pathRemaining;
  const trip: ResidentMetric =
    typeof remaining === "number"
      ? {
          label: "行程",
          value: remaining.toFixed(0),
          unit: "m",
          state:
            typeof source.pathLength === "number" && source.pathLength > 0
              ? `全程 ${source.pathLength.toFixed(0)} m · 已走 ${pct(source.pathLength - remaining, source.pathLength)}`
              : "路线长度未记录",
          glyph: "route",
        }
      : {
          label: "行程",
          value: "—",
          unit: "",
          state: TRAVEL_LABELS[source.travelState] ?? source.travelState,
          glyph: "route",
        };
  return [
    { label: "年龄", value: String(source.age), unit: "岁", state: `${stage} · ${source.occupationName}`, glyph: "age" },
    presence,
    trip,
    {
      label: "同户",
      value: String(source.familyCount),
      unit: "人",
      state: "亲属关系登记 · 不含本人",
      glyph: "kin",
    },
  ];
}

export interface ScheduleLineSource {
  entryId: string;
  startMinute: number;
  endMinute: number;
  activity: string;
  activityLabel: string;
  active: boolean;
}

export interface ScheduleSegment {
  entryId: string;
  start: number;
  width: number;
  fill: string;
  active: boolean;
  label: string;
}

/** Day segments in screenshot-safe SVG units: x/width are minutes, so no inline style is needed. */
export function buildScheduleSegments(
  lines: readonly ScheduleLineSource[],
  clockLabel: (minute: number) => string,
): ScheduleSegment[] {
  return lines
    .map((line) => {
      const start = Math.max(0, Math.min(MINUTES_PER_DAY, line.startMinute));
      const end = Math.max(start, Math.min(MINUTES_PER_DAY, line.endMinute));
      return {
        entryId: line.entryId,
        start,
        width: end - start,
        fill: ACTIVITY_TINT[line.activity as keyof typeof ACTIVITY_TINT] ?? "#6b7a86",
        active: line.active,
        label: `${clockLabel(line.startMinute)}–${clockLabel(line.endMinute)} ${line.activityLabel}`,
      };
    })
    .filter((segment) => segment.width > 0);
}

const GLYPHS: Record<ResidentGlyphKind, string> = {
  age: "M8 3h8M8 21h8M9 3v3l3 3 3-3V3M9 21v-3l3-3 3 3v3",
  duty: "M12 4a3 3 0 1 0 0 6a3 3 0 0 0 0-6M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2",
  route: "M4 20l5-9 4 5 4-8 3 4",
  kin: "M9 5a3 3 0 1 0 0 6M16 6a3 3 0 1 0 0 6M3 20v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1M14 15h2a4 4 0 0 1 4 4v1",
};

function MetricGlyph({ kind }: { kind: ResidentGlyphKind }) {
  return (
    <svg className="pp-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={GLYPHS[kind]} />
    </svg>
  );
}

function Rows({ rows }: { rows: Array<[string, ReactNode]> }) {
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

const watchAt = (minute: number): string => shichenForMinute(minute).quarterLabel;
const watchClock = (clock: string): string => {
  const [hour, minute] = clock.split(":").map(Number);
  return Number.isFinite(hour) && Number.isFinite(minute)
    ? shichenForMinute(hour * 60 + minute).quarterLabel
    : clock;
};

/** Identity plaque, live whereabouts, twelve-watch day bar and household of one resident. */
export function ResidentDetailPanel() {
  const selectedId = useSimulationStore((s) => s.selectedResidentId);
  const snapshotMinute = useSimulationStore((s) => s.snapshot?.time.totalMinutes);
  const minuteOfDay = useSimulationStore((s) => s.snapshot?.time.minuteOfDay);
  const businessStats = useSimulationStore((s) => s.snapshot?.businessStats);
  const selectResident = useSimulationStore((s) => s.selectResident);
  const world = useTownStore((s) => s.world);

  // The runner publishes snapshots without a selected resident, so the detail
  // view asks the engine for that one resident whenever the clock ticks.
  const resident = useMemo(() => {
    if (!selectedId) return undefined;
    return useSimulationStore.getState().simulation?.engine.residentSnapshot(selectedId);
  }, [selectedId, snapshotMinute]);
  const buildingIds = useMemo(() => new Set(world.buildings.map((b) => b.id)), [world]);
  // Workplaces are location ids ("wp-<buildingId>"), homes and destinations are building ids.
  const buildingIdFor = (id: string | undefined): string | undefined => {
    if (!id) return undefined;
    if (buildingIds.has(id)) return id;
    const stripped = id.startsWith("wp-") ? id.slice(3) : undefined;
    return stripped && buildingIds.has(stripped) ? stripped : undefined;
  };

  // A click on a list row must reveal the detail instead of leaving it below the fold.
  const panelRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (selectedId) panelRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [selectedId]);

  if (!selectedId) {
    return (
      <section className="panel pp-panel" data-pp-frame="record" aria-label={RESIDENT_PANEL_TITLE}>
        <h2 className="panel-title">{RESIDENT_PANEL_TITLE}</h2>
        <p className="pp-empty">点击列表查看居民详情</p>
      </section>
    );
  }
  if (!resident || resident.id !== selectedId) {
    return (
      <section className="panel pp-panel" data-pp-frame="record" aria-label={RESIDENT_PANEL_TITLE}>
        <h2 className="panel-title">{RESIDENT_PANEL_TITLE}</h2>
        <p className="pp-empty">正在读取该居民…</p>
      </section>
    );
  }

  const homeBuildingId = buildingIdFor(resident.homeBuildingId);
  const workplaceBuildingId = buildingIdFor(resident.workplaceId);
  const destinationBuildingId = buildingIdFor(resident.destinationLocationId);
  const workplaceStat = workplaceBuildingId
    ? businessStats?.find((stat) => stat.buildingId === workplaceBuildingId)
    : undefined;
  const workplaceName = workplaceBuildingId
    ? workplaceStat?.name ?? resident.workplaceLabel ?? workplaceBuildingId
    : resident.workplaceLabel;

  const metrics = buildResidentMetrics({
    age: resident.age,
    lifeStage: resident.lifeStage,
    occupationName: resident.occupationName,
    workplaceName,
    onDuty: workplaceStat
      ? { present: workplaceStat.onDutyCount, staff: workplaceStat.staffCount }
      : undefined,
    pathRemaining: resident.pathRemaining,
    pathLength: resident.pathLength,
    travelState: resident.travelState,
    destinationLabel: resident.destinationLabel,
    familyCount: resident.family.length,
  });
  const segments = buildScheduleSegments(resident.schedule, formatMinuteOfDay);
  const stage = LIFE_STAGE_LABELS[resident.lifeStage] ?? resident.lifeStage;
  const locate = (buildingId: string | undefined): ReactNode =>
    buildingId ? (
      <button
        type="button"
        className="pp-locate"
        onClick={() => focusBuilding(buildingId)}
        aria-label="在场景中定位该建筑"
      >
        定位
      </button>
    ) : null;
  const movementRows: Array<[string, ReactNode]> = [
    [
      "当前位置",
      resident.position
        ? `${resident.position.x.toFixed(1)}, ${resident.position.z.toFixed(1)} m`
        : "未在路上",
    ],
    [
      "剩余路程",
      typeof resident.pathRemaining === "number"
        ? `${resident.pathRemaining.toFixed(1)} m`
        : "无路线",
    ],
    [
      "全程",
      typeof resident.pathLength === "number" ? `${resident.pathLength.toFixed(1)} m` : "无路线",
    ],
    ["所在街区", resident.blockId ?? "—"],
    ["所在地块", resident.parcelId ?? "—"],
  ];

  return (
    <section className="panel pp-panel" data-pp-frame="record" aria-label={RESIDENT_PANEL_TITLE} ref={panelRef}>
      <h2 className="panel-title">{RESIDENT_PANEL_TITLE}</h2>
      <button type="button" className="pp-close" aria-label="关闭人物面板" onClick={() => selectResident(null)}>
        ×
      </button>
      <p className="pp-subtitle">
        {resident.name} · {stage} · {resident.age} 岁 · {resident.id}
      </p>

      <dl className="pp-metrics">
        {metrics.map((metric) => (
          <div key={metric.label}>
            <dt>
              <MetricGlyph kind={metric.glyph} />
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

      <section className="pp-module">
        <div className="pp-module-head">
          <h3>身份与住处</h3>
          <span>{resident.householdName}</span>
        </div>
        <Rows
          rows={[
            ["身份牌", resident.id],
            ["职业", resident.occupationName],
            ["户名", resident.householdName],
            ["住宅", <>{resident.homeLabel}{locate(homeBuildingId)}</>],
            [UI_TERMS.workplace, <>{workplaceName ?? "无"}{locate(workplaceBuildingId)}</>],
          ]}
        />
      </section>

      <section className="pp-module">
        <div className="pp-module-head">
          <h3>行止与行程</h3>
          <span>{segments.length} 段 · 现 {typeof minuteOfDay === "number" ? watchAt(minuteOfDay) : "—"}</span>
        </div>
        <Rows
          rows={[
            [UI_TERMS.activity, resident.currentActivityLabel],
            ["当前地点", resident.currentLocationLabel],
            [UI_TERMS.goal, <>{resident.destinationLabel}{locate(destinationBuildingId)}</>],
            [
              "下一活动",
              <span title={resident.nextActivityClock}>
                {watchClock(resident.nextActivityClock)} {resident.nextActivityLabel}
              </span>,
            ],
            ["出行状态", TRAVEL_LABELS[resident.travelState] ?? resident.travelState],
            ["当前互动", resident.interactionLabel ?? "无"],
          ]}
        />
        <svg
          className="pp-timeline"
          viewBox={`0 0 ${MINUTES_PER_DAY} 16`}
          preserveAspectRatio="none"
          role="img"
          aria-label="十二时辰行止图"
        >
          {segments.map((segment) => (
            <rect
              key={segment.entryId}
              className={segment.active ? "pp-seg is-active" : "pp-seg"}
              x={segment.start}
              y={3}
              width={segment.width}
              height={10}
              fill={segment.fill}
            >
              <title>{segment.label}</title>
            </rect>
          ))}
          {typeof minuteOfDay === "number" ? (
            <line className="pp-now" x1={minuteOfDay} x2={minuteOfDay} y1={0} y2={16} />
          ) : null}
        </svg>
        <div className="pp-ticks">
          <span>子初</span><span>卯初</span><span>午初</span><span>酉初</span><span>子初</span>
        </div>
      </section>

      <section className="pp-module">
        <div className="pp-module-head">
          <h3>家户与关系</h3>
          <span>{resident.family.length} 人</span>
        </div>
        {resident.family.length === 0 ? (
          <p className="pp-empty">无同住亲属记录</p>
        ) : (
          <div className="pp-people">
            {resident.family.map((member) => (
              <button
                key={member.residentId}
                type="button"
                className="pp-person"
                onClick={() => selectResident(member.residentId)}
              >
                <span className="pp-person-name">{member.name} · {member.age} 岁</span>
                <span className="pp-relation">
                  {RELATION_LABELS[member.relation as RelationToHead] ?? member.relation}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      <LazyDetails
        className="pp-details"
        summary={
          <>
            行止细目<span className="pp-detail-count">{movementRows.length} 项</span>
          </>
        }
      >
        <Rows rows={movementRows} />
      </LazyDetails>

      <LazyDetails
        className="pp-details"
        summary={
          <>
            全日行程<span className="pp-detail-count">{resident.schedule.length} 段</span>
          </>
        }
      >
        <div className="pp-day">
          {resident.schedule.map((line) => (
            <div key={line.entryId} className={line.active ? "pp-day-row is-active" : "pp-day-row"}>
              <span className="pp-day-time" title={`${formatMinuteOfDay(line.startMinute)}–${formatMinuteOfDay(line.endMinute)}`}>
                {watchAt(line.startMinute)}
              </span>
              <span className="pp-day-body">
                <span className="pp-day-activity">{line.activityLabel}</span>
                <span className="pp-day-place">{line.locationLabel}</span>
              </span>
            </div>
          ))}
        </div>
      </LazyDetails>

      <LazyDetails
        className="pp-details"
        summary={
          <>
            任务书要求、数据未记录<span className="pp-detail-count">{MISSING_RESIDENT_DATA.length} 项</span>
          </>
        }
      >
        <ul className="pp-missing">
          {MISSING_RESIDENT_DATA.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </LazyDetails>
    </section>
  );
}
