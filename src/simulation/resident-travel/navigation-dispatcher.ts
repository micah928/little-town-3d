import type { PedestrianAgent } from "../pedestrians/pedestrian-agent";
import type { TravelPlan } from "./travel-types";

/** Hand a planned trip to the walker. One resident never holds two trips. */
export function dispatchPlan(agent: PedestrianAgent, plan: TravelPlan, atMinute: number): void {
  agent.beginTrip(plan.path, atMinute, plan.activity);
  agent.runtime.lateArrival = plan.late;
}

export function blockAgent(agent: PedestrianAgent, reason: string, atMinute: number): void {
  agent.markBlocked(reason, atMinute);
}
