import type { BridgePass } from "../boats/boat-agent";

export interface RiverSection {
  id: string;
  /** Half-width of the zone measured along the channel, in metres. */
  halfLength: number;
  centerX: number;
  holder: string | null;
}

/** Tracks who may be under each arch right now (the boat layer owns the gate). */
export class RiverTrafficControl {
  private readonly sections: RiverSection[] = [];
  private waits = 0;

  constructor(passes: BridgePass[]) {
    for (const pass of passes) {
      this.sections.push({
        id: pass.bridge.id,
        halfLength: pass.clearance.approachDistance,
        centerX: pass.bridge.center.x,
        holder: null,
      });
    }
  }

  /** Records that a boat is waiting for the arch, for the statistics panel. */
  noteWait(): void {
    this.waits += 1;
  }

  sectionOf(x: number): RiverSection | null {
    for (const section of this.sections) {
      if (Math.abs(x - section.centerX) <= section.halfLength) return section;
    }
    return null;
  }

  setHolder(bridgeId: string, holder: string | null): void {
    const section = this.sections.find((candidate) => candidate.id === bridgeId);
    if (section) section.holder = holder;
  }

  list(): RiverSection[] {
    return this.sections.map((section) => ({ ...section }));
  }

  get waitCount(): number {
    return this.waits;
  }

  get sectionCount(): number {
    return this.sections.length;
  }
}
