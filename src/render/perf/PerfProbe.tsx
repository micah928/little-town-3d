import { useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useSimulationStore } from "../store/useSimulationStore";
import { useTownStore } from "../store/useTownStore";
import { frameStats } from "./frame-stats";

/**
 * Samples one frame per rAF tick and exposes the window as
 * window.__ltPerf so the performance panel and a headless browser can read it.
 * With `?perf=1` (or in dev) the scene graph is exposed as window.__ltScene so a
 * headless probe can hide one subtree at a time and attribute frame time.
 */
export function PerfProbe() {
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    (window as unknown as { __ltPerf?: unknown }).__ltPerf = frameStats;
  }, []);

  useEffect(() => {
    if (import.meta.env.DEV || new URLSearchParams(window.location.search).has("perf")) {
      (window as unknown as { __ltScene?: unknown }).__ltScene = scene;
      (window as unknown as { __ltTown?: unknown }).__ltTown = useTownStore;
      (window as unknown as { __ltSimulation?: unknown }).__ltSimulation = useSimulationStore;
    }
  }, [scene]);

  useFrame((state, delta) => {
    frameStats.sample(delta * 1000, state.gl);
  });

  return null;
}
