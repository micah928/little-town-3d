import type { BoatSystem } from "../boats/boat-system";
import type { CityEvent } from "./event-types";
import { WATER_EVENT_VENUE_ID, waterEventLanes, type WaterEventLane, type WaterEventZone } from "./water-event-route";

export interface WaterEventDirectorOptions {
  events: { all(): readonly CityEvent[] };
  boats: BoatSystem;
  zone: WaterEventZone | null;
  lanes?: readonly WaterEventLane[];
  /** Boats on the course at once; defaults to two per lane. */
  boatCount?: number;
  taskId?: string;
}

export interface WaterEventDirectorStats {
  active: boolean;
  racing: number;
  launched: number;
  returned: number;
  refused: number;
}

const ACTIVE = new Set(["active", "peak"]);

/**
 * Puts real boats on the real channel when a water festival opens, and takes
 * them home when it closes. The course comes from planWaterEventZone (a stretch
 * of channel with no bridge in it), the boats come from the existing fleet, and
 * every move goes through BoatSystem.cruise / returnToHome: no animation boats,
 * no teleporting across an arch, loaded hulls stay at the quay.
 */
export class WaterEventDirector {
  private readonly events: WaterEventDirectorOptions["events"];
  private readonly boats: BoatSystem;
  private readonly lanes: readonly WaterEventLane[];
  private readonly boatCount: number;
  private readonly taskId: string;
  private readonly assignments = new Map<string, WaterEventLane>();
  private active = false;
  private launched = 0;
  private returned = 0;
  private refused = 0;

  constructor(options: WaterEventDirectorOptions) {
    this.events = options.events;
    this.boats = options.boats;
    const zone: WaterEventZone | null = options.zone;
    this.lanes = options.lanes ?? (zone ? waterEventLanes(zone) : []);
    this.boatCount = Math.max(1, Math.round(options.boatCount ?? Math.max(1, this.lanes.length * 2)));
    this.taskId = options.taskId ?? "water-festival";
  }

  stats(): WaterEventDirectorStats {
    return { active: this.active, racing: this.assignments.size, launched: this.launched, returned: this.returned, refused: this.refused };
  }

  /** Hulls currently on the race course (for panels and tests). */
  racingBoatIds(): string[] {
    return [...this.assignments.keys()];
  }

  /** Called once per simulated minute from the festival scheduler. */
  tick(): void {
    // Preparation also happens on the bank; only a water-race event launches hulls.
    const event = this.events.all().find(
      (candidate) => candidate.venueId === WATER_EVENT_VENUE_ID && candidate.tags?.includes("water-race") === true,
    );
    const running = event !== undefined && ACTIVE.has(event.status) && this.lanes.length > 0;
    this.active = running;
    if (!running) {
      this.recall();
      return;
    }

    for (const [boatId, lane] of [...this.assignments]) {
      const agent = this.boats.agent(boatId);
      if (!agent) {
        this.assignments.delete(boatId);
        continue;
      }
      if (agent.hasRoute) continue;
      // Lap finished: send them round again while the festival is still open,
      // starting from whichever end they are already at so the next leg never
      // asks them to jump across an arch.
      if (this.boats.cruise(boatId, this.pointsFrom(boatId, lane), this.taskId)) continue;
      this.boats.returnToHome(boatId);
      this.assignments.delete(boatId);
      this.returned += 1;
    }

    if (this.assignments.size >= this.boatCount) return;
    for (const agent of this.boats.agents) {
      if (this.assignments.size >= this.boatCount) break;
      if (this.assignments.has(agent.id)) continue;
      if (agent.frame.entity.currentCargo > 0) continue;
      const lane = this.lanes[this.launched % this.lanes.length]!;
      if (!this.boats.cruise(agent.id, this.pointsFrom(agent.id, lane), this.taskId)) {
        this.refused += 1;
        continue;
      }
      this.assignments.set(agent.id, lane);
      this.launched += 1;
    }
  }

  /** Race points oriented from the end the hull is nearest to. */
  private pointsFrom(boatId: string, lane: WaterEventLane): readonly { x: number; y: number; z: number }[] {
    const position = this.boats.agent(boatId)?.frame.entity.position;
    if (!position) return lane.points;
    const first = lane.points[0];
    const last = lane.points[lane.points.length - 1];
    if (!first || !last) return lane.points;
    const toStart = Math.hypot(position.x - first.x, position.z - first.z);
    const toEnd = Math.hypot(position.x - last.x, position.z - last.z);
    return toEnd < toStart ? [...lane.points].reverse() : lane.points;
  }

  private recall(): void {
    for (const boatId of [...this.assignments.keys()]) {
      const ok = this.boats.returnToHome(boatId);
      this.assignments.delete(boatId);
      if (ok) this.returned += 1;
    }
  }
}

/** True when this event is the river festival (exported for tests and the UI). */
export function isWaterFestival(event: CityEvent): boolean {
  return event.venueId === WATER_EVENT_VENUE_ID;
}
