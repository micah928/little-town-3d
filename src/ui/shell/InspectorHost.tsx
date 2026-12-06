import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import { BOAT_LABELS } from "../../world/boats/boat-presets";
import { VEHICLE_LABELS } from "../../world/transport/transport-types";
import { ARCHETYPE_LABELS } from "../labels/archetype-labels";
import { EVENT_STATUS_LABELS } from "../events/event-panel-model";
import { navEntry } from "./nav-sections";
import { buildObjectSummary, ObjectInfoCard } from "./ObjectInfoCard";
import type {
  BuildingFacts,
  BusinessFacts,
  EventFacts,
  ResidentFacts,
  SummaryInput,
  VehicleFacts,
  VenueFacts,
  VesselFacts,
} from "./ObjectInfoCard";
import { clearOtherSceneSelections, clearSceneSelection, sectionForSelection } from "./scene-selection";
import {
  useUiShellStore,
  type ActiveContextTarget,
  type ScreenAnchor,
} from "./ui-shell-store";

/** The 17 detail panels travel as their own chunk; the shell never waits for them. */
const InspectorPanels = lazy(() =>
  import("./InspectorPanels").then((module) => ({ default: module.InspectorPanels })),
);

/** The head's fold state must survive the moment the lazy panels land: 尽收
 *  pressed while the module was still travelling has no .panel to walk yet. */
function FoldApply({ folded, sectionKey }: { folded: boolean; sectionKey: string }) {
  useEffect(() => {
    if (!folded) return;
    document.querySelectorAll(".inspector-body .panel").forEach((panel) => {
      panel.classList.add("is-collapsed");
    });
  }, [folded, sectionKey]);
  return null;
}

/** Paper, never a blank column: the page is announced while its module travels. */
function PanelsSkeleton() {
  return (
    <div
      data-lazy-panel="loading"
      aria-busy="true"
      aria-label="纸页正在展开"
      style={{
        display: "grid",
        gap: "18px",
        padding: "2px 0 18px",
        background: "linear-gradient(180deg, rgba(252, 246, 233, 0.98), rgba(244, 235, 217, 0.98))",
      }}
    >
      {[168, 132, 196].map((height) => (
        <span
          key={height}
          style={{
            display: "block",
            height,
            borderRadius: "2px",
            border: "1px solid rgba(122, 101, 72, 0.12)",
            background: "linear-gradient(180deg, rgba(122, 101, 72, 0.11), rgba(122, 101, 72, 0.05))",
          }}
        />
      ))}
    </div>
  );
}

type CardWorld = ReturnType<typeof useTownStore.getState>["world"];
type CardSnapshot = ReturnType<typeof useSimulationStore.getState>["snapshot"];
type CardSimulation = ReturnType<typeof useSimulationStore.getState>["simulation"];
type CardRows = ReturnType<typeof useSimulationStore.getState>["rows"];

/** Chinese names for the venue ids the dressing classifier hands out. */
const VENUE_KIND_LABELS: Record<string, string> = {
  "venue-road": "街巷",
  "venue-building": "院落",
  "venue-dock": "码头",
  "venue-bridge": "桥头",
  "venue-park": "绿地",
};

function buildingFacts(world: CardWorld | null, buildingId: string): BuildingFacts | undefined {
  const building = world?.buildings.find((entry) => entry.id === buildingId);
  if (!building) return undefined;
  const shop = world?.shops?.find((entry) => entry.buildingId === buildingId);
  const marks = [
    building.historical?.riverfront ? "临河" : "",
    building.historical?.bridgehead ? "桥头" : "",
  ].filter((mark) => mark !== "");
  return {
    floors: building.floors,
    height: building.height,
    footprintArea: building.footprintArea,
    board: shop?.board,
    archetypeLabel: building.historical ? ARCHETYPE_LABELS[building.historical.archetype] : undefined,
    note: marks.length > 0 ? marks.join(" · ") : undefined,
  };
}

function residentFacts(snapshot: CardSnapshot, rows: CardRows | null, residentId: string): ResidentFacts | undefined {
  const selected = snapshot?.selectedResident;
  if (selected && selected.id === residentId) {
    return {
      name: selected.name,
      age: selected.age,
      occupationName: selected.occupationName,
      householdName: selected.householdName,
      activityLabel: selected.currentActivityLabel,
      locationLabel: selected.currentLocationLabel,
    };
  }
  const row = rows?.find((entry) => entry.id === residentId);
  if (!row) return undefined;
  return {
    name: row.name,
    age: row.age,
    occupationName: row.occupationName,
    householdName: row.householdName,
    activityLabel: row.activityLabel,
    locationLabel: row.locationLabel,
  };
}

function businessFacts(snapshot: CardSnapshot, businessId: string): BusinessFacts | undefined {
  const business = snapshot?.businessStats.find((entry) => entry.id === businessId);
  if (!business) return undefined;
  return {
    name: business.name,
    statusLabel: business.statusLabel,
    staffCount: business.staffCount,
    onDutyCount: business.onDutyCount,
    openMinute: business.openMinute,
    closeMinute: business.closeMinute,
  };
}

function vehicleFacts(simulation: CardSimulation | null, vehicleId: string): VehicleFacts | undefined {
  const transform = simulation?.engine.vehicleTransform(vehicleId);
  if (!transform) return undefined;
  return {
    label: `${VEHICLE_LABELS[transform.type]} ${vehicleId}`,
    load: transform.load,
    capacity: transform.capacity,
    crew: transform.crew,
    hasRoute: transform.hasRoute,
  };
}

function vesselFacts(simulation: CardSimulation | null, vesselId: string): VesselFacts | undefined {
  const transform = simulation?.engine.boatTransform(vesselId);
  if (!transform) return undefined;
  return {
    label: `${BOAT_LABELS[transform.type]} ${vesselId}`,
    cargo: transform.cargo,
    capacity: transform.capacity,
    crew: transform.crew,
    hasRoute: transform.hasRoute,
    mastHeight: transform.mast.height,
  };
}

function eventFacts(snapshot: CardSnapshot, eventId: string): EventFacts | undefined {
  const events = snapshot?.events;
  const view =
    events?.live.find((entry) => entry.id === eventId) ??
    (events?.next?.id === eventId ? events.next : undefined);
  if (!view) return undefined;
  return {
    name: view.name,
    statusLabel: EVENT_STATUS_LABELS[view.status],
    participants: view.participants,
    capacity: view.capacity,
    venueId: view.venueId,
  };
}

function venueFacts(venueId: string): VenueFacts {
  const prefix = Object.keys(VENUE_KIND_LABELS).find((key) => venueId.startsWith(`${key}-`));
  if (!prefix) return { label: "场地" };
  return { label: VENUE_KIND_LABELS[prefix], referenceId: venueId.slice(prefix.length + 1) };
}

/** Everything the card may say about one selection, and nothing more. */
function summaryInputFor(
  selection: ActiveContextTarget,
  world: CardWorld | null,
  snapshot: CardSnapshot,
  rows: CardRows | null,
  simulation: CardSimulation | null,
): SummaryInput {
  switch (selection.type) {
    case "building":
    case "compound":
      return { type: selection.type, id: selection.id, building: buildingFacts(world, selection.id) };
    case "resident":
      return { type: "resident", id: selection.id, resident: residentFacts(snapshot, rows, selection.id) };
    case "business":
      return { type: "business", id: selection.id, business: businessFacts(snapshot, selection.id) };
    case "vehicle":
      return { type: "vehicle", id: selection.id, vehicle: vehicleFacts(simulation, selection.id) };
    case "vessel":
      return { type: "vessel", id: selection.id, vessel: vesselFacts(simulation, selection.id) };
    case "event":
      return { type: "event", id: selection.id, event: eventFacts(snapshot, selection.id) };
    case "venue":
      return { type: "venue", id: selection.id, venue: venueFacts(selection.id) };
  }
}

/** Air kept between the card and the viewport edge, matching ObjectInfoCard. */
const CARD_AIR = 12;
/** Half of the card's 256px width, so the clamp needs no measurement. */
const CARD_HALF = 128;
/** Headroom the tallest card needs to hang above its anchor, clear of the bar. */
const CARD_ABOVE = 176;

export interface CardLimits {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  dockX: number;
  dockY: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Reads the three pieces of shell furniture the card must never cover: the top
 * status bar, the left navigation rail and the bottom timeline. Called once per
 * layout change rather than per projected frame.
 */
function readCardLimits(): CardLimits {
  const root = document.querySelector<HTMLElement>(".app-root");
  const styles = root ? getComputedStyle(root) : null;
  const topH = Number.parseFloat(styles?.getPropertyValue("--top-h") ?? "") || 0;
  const bottomH = Number.parseFloat(styles?.getPropertyValue("--bottom-h") ?? "") || 0;
  const navRight = document.querySelector<HTMLElement>(".app-nav")?.getBoundingClientRect().right ?? 0;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const minX = Math.max(CARD_AIR + CARD_HALF, navRight + CARD_HALF + CARD_AIR);
  const minY = topH + CARD_ABOVE;
  return {
    minX,
    maxX: Math.max(minX, width - CARD_HALF - CARD_AIR),
    minY,
    maxY: Math.max(minY, height - bottomH - 60),
    dockX: width - CARD_HALF - CARD_AIR,
    dockY: minY,
  };
}

/**
 * Keeps the projected anchor inside the safe stage, and docks the card in the
 * corner when the object is off screen or its projection failed.
 */
export function placeAnchor(
  anchor: ScreenAnchor | null,
  limits: CardLimits,
): { anchor: ScreenAnchor; docked: boolean } {
  if (!anchor) return { anchor: { x: limits.dockX, y: limits.dockY }, docked: true };
  return {
    anchor: {
      x: clamp(anchor.x, limits.minX, limits.maxX),
      y: clamp(anchor.y, limits.minY, limits.maxY),
    },
    docked: false,
  };
}

/**
 * Right side of the stage: one transparent card next to the selected object,
 * and the overlay detail page only while the reader asks for it. With nothing
 * selected this component renders nothing at all.
 */
export function InspectorHost() {
  const section = useUiShellStore((s) => s.section);
  const selection = useUiShellStore((s) => s.selection);
  const detailOpen = useUiShellStore((s) => s.detailOpen);
  const anchor = useUiShellStore((s) => s.anchor);
  const bottomOpen = useUiShellStore((s) => s.bottomOpen);
  const closeDetail = useUiShellStore((s) => s.closeDetail);
  const openDetail = useUiShellStore((s) => s.openDetail);
  const setSection = useUiShellStore((s) => s.setSection);
  const select = useUiShellStore((s) => s.select);
  const selectedBuildingId = useTownStore((s) => s.selectedBuildingId);
  const selectedResidentId = useSimulationStore((s) => s.selectedResidentId);
  const entry = navEntry(section);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [allFolded, setAllFolded] = useState(false);
  const [cardLimits, setCardLimits] = useState<CardLimits>(readCardLimits);

  // The console, the bar and the rail all resize the room the card may use.
  useEffect(() => {
    const sync = () => setCardLimits(readCardLimits());
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [bottomOpen, detailOpen, selection]);

  // Only the card reads the live object. While the page is open these answer
  // null, so a snapshot tick never rerenders the panels behind it.
  const cardVisible = selection !== null && !detailOpen;
  const cardWorld = useTownStore((s) => (cardVisible ? s.world : null));
  const cardSnapshot = useSimulationStore((s) => (cardVisible ? s.snapshot : null));
  const cardRows = useSimulationStore((s) => (cardVisible ? s.rows : null));
  const cardSimulation = useSimulationStore((s) => (cardVisible ? s.simulation : null));
  const summary = useMemo(
    () =>
      selection && cardVisible
        ? buildObjectSummary(summaryInputFor(selection, cardWorld, cardSnapshot, cardRows, cardSimulation))
        : null,
    [selection, cardVisible, cardWorld, cardSnapshot, cardRows, cardSimulation],
  );

  // A selection chooses the section whose page it belongs to; opening that page
  // stays the reader's call, through the card or the left rail.
  useEffect(() => {
    const next = sectionForSelection(selection);
    if (next) useUiShellStore.setState({ section: next });
  }, [selection]);

  // A vehicle or boat picked in the scene scrolls its own detail page into view.
  useEffect(() => {
    if (!detailOpen) return;
    const title =
      selection?.type === "vehicle" ? "车马详情" : selection?.type === "vessel" ? "舟船详情" : null;
    if (!title) return;
    const align = () => {
      const body = bodyRef.current;
      if (!body) return;
      const panels = body.querySelectorAll(".panel");
      for (const panel of Array.from(panels)) {
        if (panel.querySelector(".panel-title")?.textContent?.includes(title)) {
          const top =
            panel.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;
          body.scrollTop = Math.max(0, top - 8);
          break;
        }
      }
    };
    // Panel heights settle over the first transport ticks, so keep the target pinned briefly.
    align();
    const timer = window.setInterval(align, 120);
    const stop = window.setTimeout(() => window.clearInterval(timer), 1000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [selection, detailOpen]);

  useEffect(() => {
    if (!selectedBuildingId) {
      if (useUiShellStore.getState().selection?.type === "building") select(null);
      return;
    }
    clearOtherSceneSelections("building");
    select({ type: "building", id: selectedBuildingId });
  }, [selectedBuildingId, select]);

  useEffect(() => {
    if (!selectedResidentId) {
      if (useUiShellStore.getState().selection?.type === "resident") select(null);
      return;
    }
    clearOtherSceneSelections("resident");
    select({ type: "resident", id: selectedResidentId });
  }, [selectedResidentId, select]);

  // Panels own their markup; delegation keeps every one foldable without
  // threading a prop through two dozen components.
  useEffect(() => {
    if (!detailOpen) return;
    const body = bodyRef.current;
    if (!body) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const title = target?.closest(".panel-title");
      if (!title || !body.contains(title)) return;
      title.closest(".panel")?.classList.toggle("is-collapsed");
    };
    body.addEventListener("click", onClick);
    return () => body.removeEventListener("click", onClick);
  }, [detailOpen]);

  // Freshly mounted panels start unfolded, so the head must offer 尽收 again.
  useEffect(() => {
    if (detailOpen) setAllFolded(false);
  }, [detailOpen]);

  // Esc closes the page first, then the card; nothing else lives on the right.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const shell = useUiShellStore.getState();
      if (shell.detailOpen) {
        event.preventDefault();
        event.stopPropagation();
        shell.closeDetail();
        return;
      }
      if (shell.selection) clearSceneSelection();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  const foldAll = () => {
    const next = !allFolded;
    setAllFolded(next);
    bodyRef.current?.querySelectorAll(".panel").forEach((panel) => {
      panel.classList.toggle("is-collapsed", next);
    });
  };

  const openTargetDetail = () => {
    const next = selection ? sectionForSelection(selection) : null;
    if (next) setSection(next);
    else openDetail();
  };

  if (!detailOpen) {
    if (!selection || !summary) return null;
    const placed = placeAnchor(anchor, cardLimits);
    return (
      <div className={placed.docked ? "object-card is-docked" : "object-card"}>
        <ObjectInfoCard
          summary={summary}
          anchor={placed.anchor}
          onOpenDetail={openTargetDetail}
          onDismiss={clearSceneSelection}
        />
      </div>
    );
  }

  return (
    <>
      <div className="app-inspector-scrim" onClick={closeDetail} aria-hidden="true" />
      <aside className="app-inspector is-detail" role="dialog" aria-modal="true" aria-label="信息面板">
        <div className="inspector-head">
          <div>
            <b>{entry.label}</b>
            <em>{entry.hint}</em>
          </div>
          <div className="inspector-head-actions">
            <button type="button" className="fold-all" onClick={foldAll} title="收起或展开全部纸页">
              {allFolded ? "尽展" : "尽收"}
            </button>
            <button type="button" className="nav-collapse" onClick={closeDetail} title="关闭信息面板">
              ×
            </button>
          </div>
        </div>
        <div className="inspector-body" ref={bodyRef}>
          <Suspense fallback={<PanelsSkeleton />}>
            <InspectorPanels section={section} />
            <FoldApply folded={allFolded} sectionKey={section} />
          </Suspense>
        </div>
      </aside>
    </>
  );
}
