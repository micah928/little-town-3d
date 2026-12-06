import type { ClockSettings } from "../almanac/almanac-types";
import type { SimulationTime } from "./clock-types";

export type ClockEventType =
  | "clock-tick"
  | "hour-changed"
  | "day-changed"
  | "paused"
  | "resumed"
  | "speed-changed"
  | "settings-changed";

export interface ClockEventPayload {
  time: SimulationTime;
}

export interface SpeedChangedPayload extends ClockEventPayload {
  previous: number;
  speed: number;
}

export interface SettingsChangedPayload extends ClockEventPayload {
  settings: ClockSettings;
}

/** Payload map for the clock emitter; one simulated minute produces one tick. */
export type ClockEventMap = {
  "clock-tick": ClockEventPayload;
  "hour-changed": ClockEventPayload;
  "day-changed": ClockEventPayload;
  paused: ClockEventPayload;
  resumed: ClockEventPayload;
  "speed-changed": SpeedChangedPayload;
  "settings-changed": SettingsChangedPayload;
}
