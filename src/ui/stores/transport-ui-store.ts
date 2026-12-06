import { create } from "zustand";

export type TransportLayerId = "roads" | "waterway" | "dockSlots" | "routes" | "bridgeClearance";

interface TransportUiState {
  selectedVehicleId: string | null;
  selectedBoatId: string | null;
  followVehicleId: string | null;
  followBoatId: string | null;
  showRoadNetwork: boolean;
  showWaterway: boolean;
  showDockSlots: boolean;
  showRoutes: boolean;
  showBridgeClearance: boolean;

  selectVehicle: (id: string | null) => void;
  selectBoat: (id: string | null) => void;
  clearTransportSelection: () => void;
  setFollowVehicle: (id: string | null) => void;
  setFollowBoat: (id: string | null) => void;
  toggleLayer: (layer: TransportLayerId) => void;
}

/**
 * Transport console state. Like the pedestrian store it holds only what the UI
 * needs; vehicle and boat positions stay in the simulation and are read by the
 * render layer every frame.
 */
export const useTransportUiStore = create<TransportUiState>((set) => ({
  selectedVehicleId: null,
  selectedBoatId: null,
  followVehicleId: null,
  followBoatId: null,
  showRoadNetwork: false,
  showWaterway: false,
  showDockSlots: false,
  showRoutes: false,
  showBridgeClearance: false,

  selectVehicle: (id) => set({ selectedVehicleId: id, selectedBoatId: null }),
  selectBoat: (id) => set({ selectedBoatId: id, selectedVehicleId: null }),
  clearTransportSelection: () => set({ selectedVehicleId: null, selectedBoatId: null }),
  setFollowVehicle: (id) => set({ followVehicleId: id }),
  setFollowBoat: (id) => set({ followBoatId: id }),
  toggleLayer: (layer) =>
    set((state) => {
      if (layer === "roads") return { showRoadNetwork: !state.showRoadNetwork };
      if (layer === "waterway") return { showWaterway: !state.showWaterway };
      if (layer === "dockSlots") return { showDockSlots: !state.showDockSlots };
      if (layer === "bridgeClearance") return { showBridgeClearance: !state.showBridgeClearance };
      return { showRoutes: !state.showRoutes };
    }),
}));