import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";

/**
 * Shader compilation is the first-second hitch that used to force the quality
 * governor to ignore its first two windows: 300+ programs compiling on the main
 * thread while the town starts up. three ships `compileAsync` (r152+) for exactly
 * this, so compile the finished scene once, off the critical path, as soon as it
 * has been mounted.
 */
/**
 * Measured on this machine: compiling the finished scene costs **1.8 s** of
 * main-thread shader work (93 programs × ~19 ms). Moving that work ahead of the
 * first frame only helps if something is on screen while it happens — the town
 * has no loading overlay yet, so the gate is opt-in and the default startup keeps
 * the old behaviour (compile during the first seconds, governor warm-up absorbs
 * it). `?compile=1` turns it on for the day a loading screen exists.
 */
const COMPILE_UPFRONT =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("compile") === "1";

export function SceneCompileGate() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const started = useRef(false);
  const frames = useRef(0);

  useFrame(() => {
    frames.current += 1;
    // Two frames in: sibling renderers have added their batches to the scene.
    if (!COMPILE_UPFRONT || started.current || frames.current < 2) return;
    started.current = true;
    const startedAt = performance.now();
    void gl.compileAsync(scene, camera).then(() => {
      (window as unknown as { __ltCompiledAt?: number }).__ltCompiledAt = Number(
        (performance.now() - startedAt).toFixed(0)
      );
    });
  });

  useEffect(
    () => () => {
      started.current = false;
    },
    []
  );

  return null;
}