import { Canvas } from "@react-three/fiber";
import { PerfProbe } from "../perf/PerfProbe";
import type { CrowdBenchParams } from "./crowd-bench-params";
import { CrowdBenchScene } from "./CrowdBenchScene";

/** Standalone canvas for ?bench=crowd — no town, no panels, only the crowd. */
export function CrowdBenchCanvas({ params }: { params: CrowdBenchParams }) {
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, params.dist * 0.33, params.dist], fov: 45 }}
        gl={{ antialias: true, alpha: false }}
        onCreated={({ gl }) => {
          gl.setClearColor("#c3d7e6");
        }}
      >
        <CrowdBenchScene mode={params.mode} count={params.count} dist={params.dist} />
        <PerfProbe />
      </Canvas>
    </div>
  );
}
