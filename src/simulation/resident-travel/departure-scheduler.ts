import type { TravelPlan } from "./travel-types";
import { wrapMinute } from "./travel-types";

/**
 * Holds one pending trip per resident. Plans are keyed by resident id, so a
 * replanned trip replaces the old one instead of queueing behind it.
 */
export class DepartureScheduler {
  private readonly plans = new Map<string, TravelPlan>();

  schedule(plan: TravelPlan): void {
    this.plans.set(plan.residentId, plan);
  }

  get(residentId: string): TravelPlan | undefined {
    return this.plans.get(residentId);
  }

  cancel(residentId: string): void {
    this.plans.delete(residentId);
  }

  /**
   * Plans whose departure time has arrived. Minutes are compared modulo the day
   * so a plan at 23:58 still fires; anything older than the stale window is
   * dropped rather than walked hours late.
   */
  due(nowMinuteOfDay: number, windowMinutes = 0.4, staleMinutes = 30): TravelPlan[] {
    const due: TravelPlan[] = [];
    for (const [residentId, plan] of [...this.plans.entries()]) {
      // Signed minutes since the departure, normalised to (-720, 720] so a trip
      // scheduled for later today never looks like one that expired hours ago.
      let sinceDeparture = wrapMinute(nowMinuteOfDay - plan.departureMinuteOfDay);
      if (sinceDeparture > 720) sinceDeparture -= 1440;
      // Departures that slipped past still go out, marked late upstream; only a
      // hopeless backlog older than the stale window is dropped.
      if (sinceDeparture >= -windowMinutes && sinceDeparture <= staleMinutes) {
        due.push(plan);
      } else if (sinceDeparture > staleMinutes) {
        this.plans.delete(residentId);
      }
    }
    return due.sort((a, b) => a.residentId.localeCompare(b.residentId));
  }

  get size(): number {
    return this.plans.size;
  }

  clear(): void {
    this.plans.clear();
  }
}
