export type SnowMode = "gpu" | "cpu";

/**
 * ?snow=cpu keeps the pre-Lesson-3 instanced flakes, which cost one matrix
 * write per flake per frame. It stays as the low-end fallback; the GPU sheet is
 * the default because its whole animation is a function of uTime.
 */
export function readSnowMode(search: string): SnowMode {
  return new URLSearchParams(search).get("snow") === "cpu" ? "cpu" : "gpu";
}