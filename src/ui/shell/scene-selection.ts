import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import { useTransportUiStore } from "../stores/transport-ui-store";
import { useUiShellStore, type NavSection, type SceneSelection } from "./ui-shell-store";

type SelectionType = NonNullable<SceneSelection>["type"];

/** The inspector section that owns each kind of scene selection. */
export function sectionForSelection(selection: SceneSelection): NavSection | null {
  if (!selection) return null;
  switch (selection.type) {
    case "building":
    case "compound":
      return "buildings";
    case "resident":
      return "residents";
    case "business":
      return "economy";
    case "vehicle":
    case "vessel":
      return "transport";
    case "event":
      return "events";
    case "venue":
      return "venues";
  }
}

/**
 * Keep one scene object selected at a time. The legacy stores still own the
 * ids their renderers read, so choosing a new kind clears the others.
 */
export function clearOtherSceneSelections(type: SelectionType): void {
  if (type !== "building" && type !== "compound") {
    useTownStore.getState().selectBuilding(null);
  }
  if (type !== "resident") {
    useSimulationStore.getState().selectResident(null);
  }
  if (type !== "vehicle" && type !== "vessel") {
    useTransportUiStore.getState().clearTransportSelection();
  }
}

export function focusVehicleInScene(vehicleId: string): void {
  const transform = useSimulationStore.getState().simulation?.engine.vehicleTransform(vehicleId);
  if (!transform) return;
  useTownStore.getState().focusOn(
    { x: transform.position.x, z: transform.position.z },
    { distance: 14, height: 8, y: transform.position.y + 0.8 },
  );
}

export function focusBoatInScene(boatId: string): void {
  const transform = useSimulationStore.getState().simulation?.engine.boatTransform(boatId);
  if (!transform) return;
  useTownStore.getState().focusOn(
    { x: transform.position.x, z: transform.position.z },
    { distance: 30, height: 16, y: 1.2 },
  );
}

/** Select a vehicle from the scene or a panel and optionally frame it. */
export function selectVehicleInScene(vehicleId: string, options: { focus?: boolean } = {}): void {
  clearOtherSceneSelections("vehicle");
  useTransportUiStore.getState().selectVehicle(vehicleId);
  useUiShellStore.getState().select({ type: "vehicle", id: vehicleId });
  if (options.focus) focusVehicleInScene(vehicleId);
}

/** Select a boat from the scene or a panel and optionally frame it. */
export function selectBoatInScene(boatId: string, options: { focus?: boolean } = {}): void {
  clearOtherSceneSelections("vessel");
  useTransportUiStore.getState().selectBoat(boatId);
  useUiShellStore.getState().select({ type: "vessel", id: boatId });
  if (options.focus) focusBoatInScene(boatId);
}

/** Blank ground drops every temporary selection and its highlight. */
export function clearSceneSelection(): void {
  useTownStore.getState().selectBuilding(null);
  useSimulationStore.getState().selectResident(null);
  useTransportUiStore.getState().clearTransportSelection();
  useUiShellStore.getState().select(null);
}
