// Every panel of the detail page sits behind one lazy boundary: the shell paints
// its paper frame first and this module arrives when a reader opens a section.
import { useSimulationStore } from "../../render/store/useSimulationStore";

import { ControlPanel } from "../ControlPanel";
import { BuildingInfoPanel } from "../BuildingInfoPanel";
import { CityLifePanel } from "../city/CityLifePanel";
import { CompoundPanel } from "../compound/CompoundPanel";
import { CityCalendarPanel } from "../events/CityCalendarPanel";
import { CityEventPanel } from "../events/CityEventPanel";
import { EconomyOverviewPanel } from "../economy/EconomyOverviewPanel";
import { MarketPricePanel } from "../economy/MarketPricePanel";
import { BusinessListPanel } from "../economy/BusinessListPanel";
import { BusinessDetailPanel } from "../economy/BusinessDetailPanel";
import { InventoryPanel } from "../economy/InventoryPanel";
import { TransactionPanel } from "../economy/TransactionPanel";
import { ProcurementPanel } from "../economy/ProcurementPanel";
import { ProductionPanel } from "../economy/ProductionPanel";
import { WarehousePanel } from "../economy/WarehousePanel";
import { EconomyChartsPanel } from "../economy/EconomyChartsPanel";
import {
  ActivitySummaryPanel,
  BusinessPanel,
  HouseholdPanel,
  OccupationPanel,
  PopulationPanel,
  ResidentDetailPanel,
  ResidentListPanel,
} from "../panels";
import { NavigationInfoPanel } from "../panels/NavigationInfoPanel";
import { ResidentMovementPanel } from "../panels/ResidentMovementPanel";
import { FollowResidentControl } from "../controls/FollowResidentControl";
import { RouteVisibilityControl } from "../controls/RouteVisibilityControl";
import { SceneControl } from "../controls/SceneControl";
import { TransportSceneControl } from "../controls/TransportSceneControl";
import { EconomySceneControl } from "../controls/EconomySceneControl";
import { TransportPanel } from "../panels/TransportPanel";
import { VehicleDetailPanel } from "../panels/VehicleDetailPanel";
import { BoatDetailPanel } from "../panels/BoatDetailPanel";
import { PortPanel } from "../panels/PortPanel";
import { LogisticsPanel } from "../panels/LogisticsPanel";
import { TrafficStatisticsPanel } from "../panels/TrafficStatisticsPanel";
import { VenuePanel } from "../venues/VenuePanel";
import { SavePanel } from "../save/SavePanel";
import { SeasonIcon } from "../calendar/season-icons";
import { useUiShellStore, type NavSection } from "./ui-shell-store";

export function InspectorPanels({ section }: { section: NavSection }) {
  switch (section) {
    case "buildings":
      return (
        <>
          <BuildingInfoPanel />
          <CompoundPanel />
          <NavigationInfoPanel />
        </>
      );
    case "residents":
      return (
        <>
          <PopulationPanel />
          <CityLifePanel />
          <ResidentListPanel />
          <ResidentDetailPanel />
          <HouseholdPanel />
          <OccupationPanel />
          <ActivitySummaryPanel />
          <ResidentMovementPanel />
          <FollowResidentControl />
          <RouteVisibilityControl />
        </>
      );
    case "economy":
      return (
        <>
          <EconomyOverviewPanel />
          <BusinessListPanel />
          <BusinessDetailPanel />
          <BusinessPanel />
          <MarketPricePanel />
          <InventoryPanel />
          <TransactionPanel />
          <ProcurementPanel />
          <ProductionPanel />
          <WarehousePanel />
          <EconomyChartsPanel />
          <EconomySceneControl />
        </>
      );
    case "transport":
      return (
        <>
          <TransportPanel />
          <VehicleDetailPanel />
          <BoatDetailPanel />
          <PortPanel />
          <LogisticsPanel />
          <TrafficStatisticsPanel />
          <TransportSceneControl />
        </>
      );
    case "events":
      return (
        <>
          <CityEventPanel />
          <CityCalendarPanel />
        </>
      );
    case "environment":
      return (
        <>
          <EnvironmentSummary />
          <CityCalendarPanel />
        </>
      );
    case "venues":
      return <VenuePanel />;
    case "analysis":
      return (
        <>
          <CityLifePanel />
          <CompoundPanel />
          <RouteVisibilityControl />
          <EconomySceneControl />
        </>
      );
    case "overview":
    default:
      return (
        <>
          <ControlPanel />
          <SceneControl />
          <SavePanel />
        </>
      );
  }
}

/** Weather, season and the next festival, read from the published snapshot. */
function EnvironmentSummary() {
  const snapshot = useSimulationStore((s) => s.snapshot);
  const openSeasonPanel = useUiShellStore((s) => s.openSeasonPanel);
  const weather = snapshot?.weather;
  const calendar = snapshot?.calendar;
  const season = calendar?.date.season ?? "spring";
  return (
    <section className="panel">
      <h2 className="panel-title">天时物候</h2>
      <div className="stat-grid pair">
        <div>
          <b>{weather ? `${weather.label} ${Math.round(weather.temperature)}°` : "--"}</b>
          <span>天气</span>
        </div>
        <div>
          <b>{weather ? weather.windStrength.toFixed(1) : "--"}</b>
          <span>风力</span>
        </div>
        <div>
          <button type="button" className="season-stat-button" onClick={openSeasonPanel} title="展开四时详情">
            <SeasonIcon season={season} size={18} decorative />
            <b>{calendar ? calendar.seasonLabel : "--"}</b>
            <span>季节 · 四时</span>
          </button>
        </div>
        <div>
          <b>{calendar?.termLabel ?? "--"}</b>
          <span>节令</span>
        </div>
      </div>
      <p className="panel-note">
        {weather?.remainingMinutes === undefined
          ? "天气由 seed 决定，可在调试台钉住。"
          : `天气还剩 ${weather.remainingMinutes} 分钟；天空、雾距与日光由同一时间线驱动。`}
      </p>
    </section>
  );
}
