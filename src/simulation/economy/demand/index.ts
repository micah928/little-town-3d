export type {
  DemandSummary,
  DemandWeights,
  ShoppingIntent,
  ShoppingIntentStatus,
  ShoppingNeed,
  StoreCandidate,
} from "./demand-types";
export { DEFAULT_DEMAND_WEIGHTS } from "./demand-types";
export { householdNeeds } from "./household-needs";
export { chooseCandidate, scoreCandidate } from "./store-choice";
export {
  BUDGET_HEADROOM,
  INTENT_WAIT_MINUTES,
  MAX_INTENTS_PER_HOUSEHOLD,
  ShoppingSystem,
  TRIP_TIMEOUT_MINUTES,
  type HouseholdDemandInput,
  type PlanDemandInput,
  type ShoppingDeps,
  type ShoppingPedestrians,
  type ShoppingTripRequest,
} from "./shopping-system";
