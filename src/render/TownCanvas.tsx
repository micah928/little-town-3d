import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { TownScene } from "./scene/TownScene";
import { PerfProbe } from "./perf/PerfProbe";
import { WeatherRig } from "./environment/WeatherRig";
import { MarketStalls } from "./events/MarketStalls";
import { EventDecorations } from "./events/EventDecorations";
import { FestivalAtmosphere } from "./events/FestivalAtmosphere";
import { SceneEventLabels } from "../ui/shell/SceneEventLabels";
import { clearSceneSelection } from "../ui/shell/scene-selection";
import { SelectionAnchorProjector } from "./selection/SelectionAnchorProjector";
import { AudioCameraProbe } from "../audio/AudioCameraProbe";
import { bootMark, bootStage } from "../boot/boot-progress";

/** The splash waits for a frame the renderer really drew, not for a timeout. */
function FirstFrameProbe() {
  const drawn = useRef(false);
  useFrame(({ gl }) => {
    if (drawn.current || gl.info.render.frame <= 0) return;
    drawn.current = true;
    (window as unknown as { __ltFirstFrameAt?: number }).__ltFirstFrameAt = performance.now();
    bootStage(88, "初绘成景", "正在校验灯火与水色");
    bootMark("frame");
  });
  return null;
}

/**
 * R3F-managed Canvas. Resize handling, disposal on unmount, and the
 * render loop are provided by R3F.
 */
export function TownCanvas() {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [24, 22, 28], fov: 45 }}
      gl={{ antialias: true, alpha: false }}
      onPointerMissed={() => {
        // Empty ground drops the selection, so the card goes with it; the
        // simulation keeps running.
        clearSceneSelection();
      }}
      onCreated={({ gl }) => {
        gl.setClearColor("#bcd3e6");
        bootStage(72, "点染丹青", "正在铺开汴河两岸");
      }}
    >
      <TownScene />
      <WeatherRig />
      <MarketStalls />
      <EventDecorations />
      <FestivalAtmosphere />
      <SceneEventLabels />
      <PerfProbe />
      <AudioCameraProbe />
      <SelectionAnchorProjector />
      <FirstFrameProbe />
    </Canvas>
  );
}