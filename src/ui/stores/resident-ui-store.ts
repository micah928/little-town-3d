import { create } from "zustand";
import { useTownStore } from "../../render/store/useTownStore";

/** Sentinel for an unfiltered resident list. */
export const ALL_FILTER = "__all__";

interface ResidentUiState {
  search: string;
  occupationFilter: string;
  activityFilter: string;
  setSearch: (search: string) => void;
  setOccupationFilter: (occupation: string) => void;
  setActivityFilter: (activity: string) => void;
}

/**
 * View-only state for the resident console. Simulation data stays in
 * useSimulationStore; nothing here is written back into the engine.
 */
export const useResidentUiStore = create<ResidentUiState>((set) => ({
  search: "",
  occupationFilter: ALL_FILTER,
  activityFilter: ALL_FILTER,
  setSearch: (search) => set({ search }),
  setOccupationFilter: (occupationFilter) => set({ occupationFilter }),
  setActivityFilter: (activityFilter) => set({ activityFilter }),
}));

/**
 * Locate a building from a resident panel: select it and move the camera to its
 * entrance, so the object card and BuildingInfoPanel show the same building.
 */
export function focusBuilding(buildingId: string): void {
  const town = useTownStore.getState();
  const building = town.world.buildings.find((b) => b.id === buildingId);
  if (!building) return;
  town.selectBuilding(buildingId);
  town.focusOn(
    { x: building.entrance.x, z: building.entrance.z },
    { distance: 22, height: 14, y: building.entrance.y }
  );
}
