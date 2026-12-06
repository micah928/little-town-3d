import { useEffect, useMemo, type ReactElement } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import { useTransportUiStore } from "../../ui/stores/transport-ui-store";
import { BuildingInfoPanel } from "../../ui/BuildingInfoPanel";
import {
  ActivitySummaryPanel,
  BusinessPanel,
  HouseholdPanel,
  OccupationPanel,
  PopulationPanel,
  ResidentDetailPanel,
  ResidentListPanel,
  SimulationClockPanel,
} from "../../ui/panels";
import { NavigationInfoPanel } from "../../ui/panels/NavigationInfoPanel";
import { ResidentMovementPanel } from "../../ui/panels/ResidentMovementPanel";
import { TransportPanel } from "../../ui/panels/TransportPanel";
import { VehicleDetailPanel } from "../../ui/panels/VehicleDetailPanel";
import { BoatDetailPanel } from "../../ui/panels/BoatDetailPanel";
import { PortPanel } from "../../ui/panels/PortPanel";
import { LogisticsPanel } from "../../ui/panels/LogisticsPanel";
import { TrafficStatisticsPanel } from "../../ui/panels/TrafficStatisticsPanel";
import type { ResidentListRow } from "../../simulation/runtime/simulation-snapshot-types";
import type { Building, TownWorld } from "../../world/types";

/** Dev-only panel lab: one real panel inside the real 430 px detail rail. */
export const READOUT_ID = "panel-lab-readout";
const DEFAULT_PICK = "restaurant";

type LabNeed = "none" | "resident" | "vehicle" | "boat";

interface LabEntry {
  label: string;
  element: ReactElement;
  need: LabNeed;
}

/** Fixed panel picks; any other value is read as a building archetype or a building id. */
const LAB_PANELS: Record<string, LabEntry> = {
  resident: { label: "人物传记", element: <ResidentDetailPanel />, need: "resident" },
  business: { label: "商铺经营", element: <BusinessPanel />, need: "none" },
  population: { label: "户口簿", element: <PopulationPanel />, need: "none" },
  activity: { label: "行迹分布", element: <ActivitySummaryPanel />, need: "none" },
  occupation: { label: "百业分布", element: <OccupationPanel />, need: "none" },
  household: { label: "户口亲缘", element: <HouseholdPanel />, need: "resident" },
  residentlist: { label: "人物名录", element: <ResidentListPanel />, need: "resident" },
  movement: { label: "行旅脚程", element: <ResidentMovementPanel />, need: "resident" },
  navigation: { label: "行旅指引", element: <NavigationInfoPanel />, need: "resident" },
  transport: { label: "舟车簿", element: <TransportPanel />, need: "none" },
  vehicle: { label: "车马详情", element: <VehicleDetailPanel />, need: "vehicle" },
  boat: { label: "舟船详情", element: <BoatDetailPanel />, need: "boat" },
  port: { label: "津渡泊位", element: <PortPanel />, need: "none" },
  logistics: { label: "货运簿", element: <LogisticsPanel />, need: "none" },
  traffic: { label: "衢路统计", element: <TrafficStatisticsPanel />, need: "none" },
  clock: { label: "钟漏", element: <SimulationClockPanel />, need: "none" },
};

/** ?pick=<panel key> | res-NNNN | an archetype or a building id. */
function entryOf(pick: string): LabEntry | undefined {
  if (pick === "building") return undefined;
  if (Object.prototype.hasOwnProperty.call(LAB_PANELS, pick)) return LAB_PANELS[pick];
  if (pick.startsWith("res-")) return LAB_PANELS.resident;
  return undefined;
}

/** Prefer a building that exercises the most layers: a shop, upper floors, or a walled compound. */
function pickBuilding(world: TownWorld, key: string): Building | undefined {
  const exact = key === "building" ? undefined : world.buildings.find((building) => building.id === key);
  if (exact) return exact;
  const score = (building: Building): number =>
    (building.historical?.floorUses?.length ?? 0) * 2 +
    (building.historical?.compound?.parts.length ?? 0) +
    (world.shops?.some((shop) => shop.buildingId === building.id) ? 2 : 0);
  return world.buildings
    .filter((building) => building.historical?.archetype === (key === "building" ? DEFAULT_PICK : key))
    .slice()
    .sort((a, b) => score(b) - score(a))[0];
}

/**
 * The fullest day wins so one screenshot covers every module: a household, a
 * workplace and a scheduled round of errands. A stated res-NNNN id wins over it.
 */
function pickResidentId(stated: string): string | undefined {
  const store = useSimulationStore.getState();
  const sim = store.simulation;
  const rows: ResidentListRow[] = store.rows.length > 0 ? store.rows : sim ? sim.engine.residentRows() : [];
  if (stated !== "resident") return stated;
  if (!sim) return rows[0]?.id;
  let bestId: string | undefined;
  let bestScore = -1;
  for (const row of rows.filter((entry) => entry.lifeStage === "adult" && entry.occupationId).slice(0, 200)) {
    const snapshot = sim.engine.residentSnapshot(row.id);
    if (!snapshot) continue;
    const score =
      snapshot.family.length * 3 +
      snapshot.schedule.length +
      (snapshot.workplaceId ? 2 : 0) +
      (typeof snapshot.pathRemaining === "number" ? 2 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestId = row.id;
    }
  }
  return bestId ?? rows[0]?.id;
}

/** Vehicle and boat ids publish with the first transport snapshot, so poll briefly. */
function useFleetSelection(need: LabNeed): void {
  useEffect(() => {
    if (need !== "vehicle" && need !== "boat") return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      const engine = useSimulationStore.getState().simulation?.engine;
      const id = need === "vehicle" ? engine?.vehicleTransforms()[0]?.vehicleId : engine?.boatTransforms()[0]?.boatId;
      if (id) {
        const ui = useTransportUiStore.getState();
        if (need === "vehicle") ui.selectVehicle(id);
        else ui.selectBoat(id);
        window.clearInterval(timer);
      } else if (tries > 240) {
        window.clearInterval(timer);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [need]);
}

const LAB_CSS = `
.lab-root { position: fixed; inset: 0; --top-h: 0px; --bottom-h: 0px; background: #d9c69f; }
.lab-backdrop { position: absolute; inset: 0; background: radial-gradient(120% 90% at 42% 26%, #f2e8d3, #dccbaa 58%, #c9d2c2 100%); }
.lab-root .app-inspector.is-detail { top: 0; bottom: 0; animation: none; }
.lab-root .inspector-body { padding: 0 0 18px; }
.lab-readout { position: absolute; top: 18px; left: 20px; margin: 0; color: #3c3121; font: 14px/1.6 var(--serif); letter-spacing: 0.04em; }
.lab-readout::before { content: "检视页 "; color: #6a5a42; }
`;

export function PanelsLab() {
  const world = useTownStore((state) => state.world);
  const selectBuilding = useTownStore((state) => state.selectBuilding);
  const selectedBuildingId = useTownStore((state) => state.selectedBuildingId);
  const selectResident = useSimulationStore((state) => state.selectResident);
  const selectedResident = useSimulationStore((state) => state.snapshot?.selectedResident);
  const businessCount = useSimulationStore((state) => state.snapshot?.businessStats?.length ?? 0);
  const selectedResidentId = useSimulationStore((state) => state.selectedResidentId);
  const selectedVehicleId = useTransportUiStore((state) => state.selectedVehicleId);
  const selectedBoatId = useTransportUiStore((state) => state.selectedBoatId);
  const pick = useMemo(() => new URLSearchParams(window.location.search).get("pick") ?? DEFAULT_PICK, []);
  const entry = entryOf(pick);
  const need: LabNeed = entry ? entry.need : "none";
  const target = useMemo(() => (entry ? undefined : pickBuilding(world, pick)), [world, pick, entry]);
  const residentId = useMemo(
    () => (need === "resident" ? pickResidentId(pick.startsWith("res-") ? pick : "resident") : undefined),
    [need, pick]
  );
  useFleetSelection(need);

  useEffect(() => {
    if (!entry && target) selectBuilding(target.id);
    if (need === "resident" && residentId) selectResident(residentId);
  }, [entry, target, need, residentId, selectBuilding, selectResident]);

  const shown = world.buildings.find((building) => building.id === selectedBuildingId) ?? target;
  const resident = selectedResident?.id === residentId ? selectedResident : undefined;
  // "ready" doubles as the capture gate: it must mean the panel already has its subject.
  const subject =
    need === "resident"
      ? resident
        ? `${resident.id} · ${resident.name} · ${resident.occupationName}`
        : selectedResidentId
          ? `${selectedResidentId} · 详情待发布`
          : ""
      : need === "vehicle"
        ? selectedVehicleId ?? ""
        : need === "boat"
          ? selectedBoatId ?? ""
          : "ok";
  const readout = entry
    ? subject
      ? `panel-lab ready · ${entry.label} · ${subject}`
      : `panel-lab loading · ${entry.label} · ${residentId ?? "无居民"}`
    : shown
      ? `panel-lab ready · ${shown.id} · ${shown.historical?.archetype ?? shown.type} · ${shown.floors} 层`
      : `panel-lab ready · 无匹配建筑 · 铺户 ${businessCount} 家`;

  return (
    <div className="lab-root">
      <style>{LAB_CSS}</style>
      <div className="lab-backdrop" aria-hidden="true" />
      <output id={READOUT_ID} className="lab-readout">{readout}</output>
      <aside
        className="app-inspector is-detail"
        role="dialog"
        aria-modal="true"
        aria-label="信息面板（检视页）"
      >
        <div className="inspector-body">{entry ? entry.element : <BuildingInfoPanel />}</div>
      </aside>
    </div>
  );
}
