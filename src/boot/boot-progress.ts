/**
 * The bridge between the static splash in index.html and the modules that do
 * the real boot work. Every value written here comes from a completed step;
 * the splash never advances on a timer.
 */
export type BootMark = "ui" | "frame";

interface BootBridge {
  readonly skip: boolean;
  set(progress: number, stage?: string, detail?: string): void;
  mark(mark: BootMark): void;
  fail(message: string): void;
}

declare global {
  interface Window {
    __ltBoot?: BootBridge;
  }
}

function bridge(): BootBridge | null {
  if (typeof window === "undefined") return null;
  return window.__ltBoot ?? null;
}

/** Advance to a real milestone. The bridge clamps regressions and no-ops without a DOM. */
export function bootStage(progress: number, stage?: string, detail?: string): void {
  bridge()?.set(progress, stage, detail);
}

/** Main UI and the first rendered frame are both required before 100%. */
export function bootMark(mark: BootMark): void {
  bridge()?.mark(mark);
}

export function bootFail(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  const target = bridge();
  if (target) target.fail(message);
  else if (typeof console !== "undefined") console.error("[boot]", error);
}

export function bootSkipped(): boolean {
  return bridge()?.skip === true;
}