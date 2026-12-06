import { create } from "zustand";

export type EconomyPanelId =
  | "overview"
  | "market"
  | "businesses"
  | "inventory"
  | "transactions"
  | "procurement"
  | "production"
  | "warehouse"
  | "charts";

export type EconomyLayerId = "businesses" | "stock" | "procurement" | "production" | "goodsFlow" | "customers" | "shortages";

interface EconomyUiState {
  selectedBusinessId: string | null;
  panel: EconomyPanelId;
  showBusinesses: boolean;
  showStock: boolean;
  showProcurement: boolean;
  showProduction: boolean;
  showGoodsFlow: boolean;
  showCustomers: boolean;
  showShortages: boolean;

  selectBusiness: (id: string | null) => void;
  setPanel: (panel: EconomyPanelId) => void;
  toggleLayer: (layer: EconomyLayerId) => void;
}

/**
 * Economy console state. Only selection and layer toggles live here: balances,
 * shelves and trades stay in the simulation and are polled by the panels.
 */
export const useEconomyUiStore = create<EconomyUiState>((set) => ({
  selectedBusinessId: null,
  panel: "overview",
  showBusinesses: false,
  showStock: false,
  showProcurement: false,
  showProduction: false,
  showGoodsFlow: false,
  showCustomers: false,
  showShortages: true,

  selectBusiness: (id) => set({ selectedBusinessId: id }),
  setPanel: (panel) => set({ panel }),
  toggleLayer: (layer) =>
    set((state) => {
      if (layer === "businesses") return { showBusinesses: !state.showBusinesses };
      if (layer === "stock") return { showStock: !state.showStock };
      if (layer === "procurement") return { showProcurement: !state.showProcurement };
      if (layer === "production") return { showProduction: !state.showProduction };
      if (layer === "goodsFlow") return { showGoodsFlow: !state.showGoodsFlow };
      if (layer === "customers") return { showCustomers: !state.showCustomers };
      return { showShortages: !state.showShortages };
    }),
}));
