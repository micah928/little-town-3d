import { create } from "zustand";

export interface PedestrianDebugLayers {
  walkNetwork: boolean;
  entrances: boolean;
  paths: boolean;
}

interface PedestrianUiState {
  followResidentId: string | null;
  routeVisible: boolean;
  debugLayers: PedestrianDebugLayers;
  /** Ground-plate crowd density overlay (Stage 7). */
  showHeatmap: boolean;
  setFollowResident: (id: string | null) => void;
  toggleRouteVisible: () => void;
  toggleDebugLayer: (key: keyof PedestrianDebugLayers) => void;
  toggleHeatmap: () => void;
  reset: () => void;
}

const DEFAULT_DEBUG: PedestrianDebugLayers = {
  walkNetwork: false,
  entrances: false,
  paths: false,
};

/**
 * Camera-follow and route-visibility switches. Deliberately separate from both
 * the town store and the simulation store: these are view preferences that must
 * not invalidate the simulation snapshot.
 */
export const usePedestrianUiStore = create<PedestrianUiState>((set, get) => ({
  followResidentId: null,
  routeVisible: true,
  debugLayers: { ...DEFAULT_DEBUG },
  // ?heat=1 boots with the crowd overlay on, so a screenshot URL stays one line.
  showHeatmap: typeof window !== "undefined" && new URLSearchParams(window.location.search).get("heat") === "1",

  setFollowResident: (id) => set({ followResidentId: id }),
  toggleRouteVisible: () => set({ routeVisible: !get().routeVisible }),
  toggleDebugLayer: (key) =>
    set({ debugLayers: { ...get().debugLayers, [key]: !get().debugLayers[key] } }),
  toggleHeatmap: () => set({ showHeatmap: !get().showHeatmap }),
  reset: () =>
    set({ followResidentId: null, routeVisible: true, debugLayers: { ...DEFAULT_DEBUG }, showHeatmap: false }),
}));
