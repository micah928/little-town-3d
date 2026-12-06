import type { BoatPreset } from "../../world/boats/boat-presets";
import type { BridgeClearanceConfig } from "./bridge-clearance";

export type MastState = "raised" | "lowering" | "lowered" | "raising";

export interface MastStatus {
  state: MastState;
  /** 0 = fully down, 1 = fully raised. */
  extension: number;
  /** Current height of the mast top above the waterline. */
  height: number;
}

/** Mast machinery: a small state machine driven purely by simulated seconds. */
export class MastController {
  private state: MastState = "raised";
  private extension = 1;

  constructor(private readonly preset: BoatPreset) {}

  get mastHeight(): number {
    return this.preset.mastHeight;
  }

  get currentState(): MastState {
    return this.state;
  }

  status(): MastStatus {
    return {
      state: this.state,
      extension: Math.round(this.extension * 1000) / 1000,
      height: Math.round(this.preset.mastHeight * this.extension * 1000) / 1000,
    };
  }

  /** Asks the crew to raise or lower the mast; progress advances in `advance`. */
  request(raised: boolean): void {
    if (raised) {
      if (this.state === "raised" || this.state === "raising") return;
      this.state = "raising";
    } else {
      if (this.state === "lowered" || this.state === "lowering") return;
      this.state = "lowering";
    }
  }

  advance(seconds: number): void {
    if (seconds <= 0) return;
    if (this.state === "lowering") {
      this.extension -= seconds / Math.max(1, this.preset.loweringSeconds);
      if (this.extension <= 0) {
        this.extension = 0;
        this.state = "lowered";
      }
    } else if (this.state === "raising") {
      this.extension += seconds / Math.max(1, this.preset.raisingSeconds);
      if (this.extension >= 1) {
        this.extension = 1;
        this.state = "raised";
      }
    }
  }

  get isBusy(): boolean {
    return this.state === "lowering" || this.state === "raising";
  }

  get isDown(): boolean {
    return this.state === "lowered" || (this.state === "lowering" && this.extension <= 0.02);
  }

  /** True when the current mast top fits under the arch. */
  fitsUnder(clearance: BridgeClearanceConfig): boolean {
    return this.preset.mastHeight * this.extension + clearance.clearanceSafetyMargin <= clearance.openingHeight;
  }
}
