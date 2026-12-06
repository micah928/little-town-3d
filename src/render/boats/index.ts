/**
 * Boat render layer (phase 5): six Northern-Song river boat types as seven
 * instanced part batches — hull, cabin, mast, flag, oars, crew and cargo.
 * Mast height is scaled by MastStatus.extension, oars stroke with speed, cargo
 * stacks follow cargo / capacity, and clicking a hull selects the boat.
 */
export { BoatRenderer } from "./BoatRenderer";
export {
  BoatAnimationClock,
  BoatBatches,
  boatAnimationClock,
  type BoatPartBatch,
} from "./boat-batches";
export { BoatInstanceRegistry, boatInstanceRegistry, selectBoatAt } from "./boat-picking";
export {
  BOAT_CAPACITY,
  BOAT_HIDE_DISTANCE,
  BOAT_PARTS,
  BOAT_PROPORTIONS,
  BOAT_WATERLINE_Y,
  CARGO_SLOTS,
  CREW_SEATS,
  type BoatColorSlot,
  type BoatPartId,
  type BoatPartSpec,
  type BoatProportions,
  type CargoSlot,
  type CrewSeat,
} from "./boat-parts";
export type { BoatTransform } from "../../simulation/boats/boat-types";
export type { BoatType } from "../../world/boats/boat-presets";
