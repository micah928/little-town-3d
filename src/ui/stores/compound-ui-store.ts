import { create } from "zustand";

/** Sub-layers of the compound debug view; the master switch lives in the town layer panel. */
interface CompoundUiState {
  showBounds: boolean;
  showCourtyards: boolean;
  showEntrances: boolean;
  showPaths: boolean;
  toggle: (key: "bounds" | "courtyards" | "entrances" | "paths") => void;
}

export const useCompoundUiStore = create<CompoundUiState>((set) => ({
  showBounds: true,
  showCourtyards: true,
  showEntrances: true,
  showPaths: true,
  toggle: (key) =>
    set((state) => {
      switch (key) {
        case "bounds":
          return { showBounds: !state.showBounds };
        case "courtyards":
          return { showCourtyards: !state.showCourtyards };
        case "entrances":
          return { showEntrances: !state.showEntrances };
        default:
          return { showPaths: !state.showPaths };
      }
    }),
}));
