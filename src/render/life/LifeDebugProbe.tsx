import { useEffect } from "react";
import { useSimulationStore } from "../store/useSimulationStore";

interface DoorDebugView {
  events: Array<{ buildingId: string; action: string; at: number; source: string }>;
  last: { buildingId: string; action: string; at: number; source: string } | null;
  requests: Array<{ buildingId: string; action: string; source: string; at: number }>;
  sources: { click: number; npc: number };
  active: number;
  states: Array<{ buildingId: string; phase: string; angle: number }>;
}

function doorDebug(): DoorDebugView | null {
  return (window as unknown as { __ltDoorDebug?: DoorDebugView }).__ltDoorDebug ?? null;
}

function state() {
  const simulation = useSimulationStore.getState().simulation;
  const pedestrians = simulation?.pedestrians;
  const summary = pedestrians?.summary();
  const door = doorDebug();
  return {
    minute: simulation?.engine.time.totalMinutes ?? null,
    agents: summary?.total ?? 0,
    moving: summary?.moving ?? 0,
    door: pedestrians?.doorMetrics?.() ?? null,
    lifeEvents: pedestrians?.lifeEvents?.(12) ?? [],
    doorDebug: door
      ? {
          events: door.events.length,
          last: door.last,
          requests: door.requests.length,
          sources: door.sources,
          active: door.active,
          states: door.states,
        }
      : null,
  };
}

/** Test-only read bridge for the NPC door and life-event pipeline. */
export function LifeDebugProbe() {
  useEffect(() => {
    const enabled =
      import.meta.env.DEV ||
      (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("life-test"));
    if (!enabled) return;
    const api = Object.assign(() => state(), {
      state,
      events: (limit = 20) => useSimulationStore.getState().simulation?.pedestrians?.lifeEvents?.(limit) ?? [],
      doors: doorDebug,
    });
    (window as unknown as { __ltLifeDebug?: typeof api }).__ltLifeDebug = api;
    return () => {
      const host = window as unknown as { __ltLifeDebug?: typeof api };
      if (host.__ltLifeDebug === api) delete host.__ltLifeDebug;
    };
  }, []);
  return null;
}
