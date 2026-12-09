import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BridgeheadSimulation } from "../../simulation/bridgehead-physics/bridgehead-simulation";
import { PhysicsDebugLines } from "./debug-draw";
import { BridgeheadActors } from "./actors";
import { setBridgeheadStandHandle } from "./bridgehead-stand-bridge";

interface StandRuntime {
  readonly sim: BridgeheadSimulation;
  readonly actors: BridgeheadActors;
  readonly debug: PhysicsDebugLines;
  disposed: boolean;
}

export function BridgeheadStand() {
  const scene = useThree((state) => state.scene);
  const runtime = useRef<StandRuntime | null>(null);

  useEffect(() => {
    let cancelled = false;
    let current: StandRuntime | null = null;
    void BridgeheadSimulation.create().then((sim) => {
      if (cancelled) {
        sim.dispose();
        return;
      }
      const actors = new BridgeheadActors();
      const debug = new PhysicsDebugLines();
      scene.add(actors.group);
      scene.add(debug.lines);
      current = { sim, actors, debug, disposed: false };
      runtime.current = current;
      setBridgeheadStandHandle({
        status: () => (current && !current.disposed ? current.sim.getStatus() : null),
        paused: () => current?.sim.paused ?? false,
        togglePause: () => { if (current) current.sim.setPaused(!current.sim.paused); },
        resetCargo: () => current?.sim.resetCargo(),
        resetAll: () => current?.sim.reset(),
        toggleWind: () => current?.sim.toggleWind() ?? false,
        windOn: () => current?.sim.getStatus().water.windEnabled ?? false,
        setCurrent: (dirX, dirZ, speed) => current?.sim.setWaterCurrent(dirX, dirZ, speed),
        setSpeed: (scale) => current?.sim.setCarrySpeedScale(scale),
        setDebug: (visible) => {
          if (!current) return;
          current.debug.lines.visible = visible;
          current.actors.setSamplePointsVisible(visible);
        },
        debugVisible: () => current?.debug.lines.visible ?? false,
      });
      (window as unknown as { __bridgeheadSim?: BridgeheadSimulation }).__bridgeheadSim = sim;
    });
    return () => {
      cancelled = true;
      setBridgeheadStandHandle(null);
      delete (window as unknown as { __bridgeheadSim?: BridgeheadSimulation }).__bridgeheadSim;
      if (current) {
        current.disposed = true;
        scene.remove(current.actors.group);
        scene.remove(current.debug.lines);
        current.actors.dispose();
        current.debug.dispose();
        current.sim.dispose();
        current = null;
      }
      runtime.current = null;
    };
  }, [scene]);

  useFrame((_state, delta) => {
    const current = runtime.current;
    if (!current || current.disposed) return;
    current.sim.update(delta);
    const status = current.sim.getStatus();
    current.actors.sync(status.cargo, status.boat, current.sim.boat.body, current.sim.cargo.porterBodies, current.sim.field);
    if (current.debug.lines.visible) current.debug.update(current.sim.runtime.world);
  });

  return null;
}