export type HistoricalPropKind =
  | "tree"
  | "bush"
  | "reed"
  | "lamp"
  | "bench"
  | "crate"
  | "basket"
  | "barrel"
  | "jar"
  | "table"
  | "counter"
  | "shelf"
  | "awning"
  | "signpost"
  | "wheelbarrow"
  | "cart"
  | "boat"
  | "mooring-post"
  | "awning-stall"
  | "plank"
  | "flower-bed"
  | "grass-tuft";

export interface PropRule {
  category: "transport" | "dock" | "market" | "shop" | "street" | "cargo" | "plant";
  /** Ground clearance needed, in metres. */
  clearance: number;
  scale: [number, number];
  placement: "road-edge" | "dock" | "shopfront" | "bank" | "park" | "yard";
}

export const HISTORICAL_PROP_RULES: Record<HistoricalPropKind, PropRule> = {
  tree: { category: "plant", clearance: 1.2, scale: [0.7, 1.3], placement: "park" },
  bush: { category: "plant", clearance: 0.6, scale: [0.6, 1.1], placement: "park" },
  reed: { category: "plant", clearance: 0.4, scale: [0.5, 0.9], placement: "bank" },
  lamp: { category: "street", clearance: 0.4, scale: [1, 1], placement: "road-edge" },
  bench: { category: "street", clearance: 0.6, scale: [1, 1], placement: "road-edge" },
  crate: { category: "cargo", clearance: 0.7, scale: [0.8, 1.2], placement: "dock" },
  basket: { category: "cargo", clearance: 0.5, scale: [0.8, 1.1], placement: "shopfront" },
  barrel: { category: "cargo", clearance: 0.5, scale: [0.9, 1.1], placement: "dock" },
  jar: { category: "cargo", clearance: 0.45, scale: [0.8, 1.1], placement: "shopfront" },
  table: { category: "market", clearance: 0.8, scale: [1, 1], placement: "shopfront" },
  counter: { category: "shop", clearance: 0.6, scale: [1, 1], placement: "shopfront" },
  shelf: { category: "shop", clearance: 0.5, scale: [1, 1], placement: "shopfront" },
  awning: { category: "shop", clearance: 1.6, scale: [1, 1], placement: "shopfront" },
  signpost: { category: "street", clearance: 0.4, scale: [1, 1], placement: "road-edge" },
  wheelbarrow: { category: "transport", clearance: 1.0, scale: [1, 1], placement: "road-edge" },
  cart: { category: "transport", clearance: 1.6, scale: [1, 1], placement: "road-edge" },
  boat: { category: "dock", clearance: 3.0, scale: [1, 1], placement: "dock" },
  "mooring-post": { category: "dock", clearance: 0.4, scale: [1, 1], placement: "dock" },
  "awning-stall": { category: "market", clearance: 1.4, scale: [1, 1], placement: "shopfront" },
  plank: { category: "dock", clearance: 0.4, scale: [1, 1], placement: "dock" },
  "flower-bed": { category: "plant", clearance: 0.5, scale: [0.8, 1.2], placement: "park" },
  "grass-tuft": { category: "plant", clearance: 0.15, scale: [0.6, 1.1], placement: "park" },
};
