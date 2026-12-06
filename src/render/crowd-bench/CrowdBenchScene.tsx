import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { createCrowdBenchState, type CrowdBenchMode } from "./crowd-bench-state";

/**
 * A flat stage for the crowd-rendering benchmark: the same walkers rendered
 * three different ways, so the frame numbers differ only by how they are drawn.
 */
export function CrowdBenchScene({
  mode,
  count,
  dist,
}: {
  mode: CrowdBenchMode;
  count: number;
  dist: number;
}) {
  const state = useMemo(() => createCrowdBenchState(mode, count), [mode, count]);
  const { camera } = useThree();

  useEffect(() => {
    camera.position.set(0, dist * 0.33, dist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera, dist]);

  useEffect(() => () => state.dispose(), [state]);

  useFrame((frame, delta) => {
    state.frame(Math.min(delta, 0.1), frame.camera.position);
  });

  return (
    <>
      <color attach="background" args={["#c3d7e6"]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <planeGeometry args={[900, 900]} />
        <meshStandardMaterial color="#d3c7ac" />
      </mesh>
      <primitive object={state.object} />
      <ambientLight intensity={1.4} />
      <directionalLight position={[60, 90, 40]} intensity={1.6} />
    </>
  );
}
