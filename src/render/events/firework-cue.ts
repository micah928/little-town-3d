export const FIREWORK_CUE_EVENT = "lt-firework-cue";

export interface FireworkCueDetail {
  kind: "launch" | "burst";
  position: [number, number, number];
}

/** The visual firework is the only source of firework timing; audio listens, it never keeps its own clock. */
export function dispatchFireworkCue(kind: FireworkCueDetail["kind"], position: [number, number, number]): void {
  window.dispatchEvent(new CustomEvent<FireworkCueDetail>(FIREWORK_CUE_EVENT, { detail: { kind, position } }));
}
