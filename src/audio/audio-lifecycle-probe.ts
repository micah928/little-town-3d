import { useSyncExternalStore } from "react";

/**
 * Test-only mount switch for the audio layer. It deliberately lives outside
 * React so the probe can tear the real components down and mount them again
 * without rebuilding the whole app shell.
 */
type Listener = () => void;

const listeners = new Set<Listener>();
let mounted = true;
let epoch = 0;
let enabledCache: boolean | null = null;

function probeEnabled(): boolean {
  if (enabledCache !== null) return enabledCache;
  if (typeof window === "undefined") {
    enabledCache = false;
    return enabledCache;
  }
  const forced = new URLSearchParams(window.location.search).get("audio-test") === "1";
  enabledCache = Boolean(import.meta.env.DEV) || forced;
  return enabledCache;
}

function mountedSnapshot(): boolean {
  return !probeEnabled() || mounted;
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAudioLifecycleMounted(): boolean {
  return useSyncExternalStore(subscribe, mountedSnapshot, () => true);
}

export interface AudioLifecycleState {
  enabled: boolean;
  mounted: boolean;
  epoch: number;
}

function state(): AudioLifecycleState {
  return { enabled: probeEnabled(), mounted, epoch };
}

export function installAudioLifecycleProbe(): () => void {
  if (!probeEnabled()) return () => {};
  const api = {
    state,
    unmount: () => {
      if (!probeEnabled() || !mounted) return state();
      mounted = false;
      epoch += 1;
      for (const listener of listeners) listener();
      return state();
    },
    mount: () => {
      if (!probeEnabled() || mounted) return state();
      mounted = true;
      epoch += 1;
      for (const listener of listeners) listener();
      return state();
    },
  };
  const host = window as unknown as { __ltAudioLifecycle?: typeof api };
  host.__ltAudioLifecycle = api;
  return () => {
    if (host.__ltAudioLifecycle === api) delete host.__ltAudioLifecycle;
  };
}
