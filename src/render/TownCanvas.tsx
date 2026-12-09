import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { TownScene } from "./scene/TownScene";
import { PerfProbe } from "./perf/PerfProbe";
import { ShadowRangeDriver } from "./scene/ShadowRangeDriver";
import { QualityGovernor } from "./QualityGovernor";
import { SceneCompileGate } from "./scene/SceneCompileGate";
import { BloomComposer } from "./postprocessing/BloomComposer";
import { readPostSettings } from "./postprocessing/post-settings";
import { ACESFilmicToneMapping, AgXToneMapping } from "three";
import { WeatherRig } from "./environment/WeatherRig";
import { MarketStalls } from "./events/MarketStalls";
import { EventDecorations } from "./events/EventDecorations";
import { FestivalAtmosphere } from "./events/FestivalAtmosphere";
import { SceneEventLabels } from "../ui/shell/SceneEventLabels";
import { clearSceneSelection } from "../ui/shell/scene-selection";
import { SelectionAnchorProjector } from "./selection/SelectionAnchorProjector";
import { AudioCameraProbe } from "../audio/AudioCameraProbe";
import { bootMark, bootStage } from "../boot/boot-progress";
import { readBridgeheadTestParams } from "./bridgehead/bridgehead-params";
import { BridgeheadPhysicsScene } from "./bridgehead/BridgeheadPhysicsScene";
import { readStandCamera } from "./bridgehead/stand-camera";

/** ?scene=bridgehead-physics-test swaps the city content, never the renderer, camera or loop. */
const bridgeheadStand = readBridgeheadTestParams(window.location.search) !== null;
/** ?post=0 keeps the pre-Lesson-1 direct-to-screen pipeline, for A/B shots. */
const postSettings = readPostSettings(window.location.search);
const standCamera = readStandCamera(window.location.search);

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
      camera={{ position: bridgeheadStand ? standCamera.position : [24, 22, 28], fov: 45 }}
      gl={{
        antialias: !postSettings.enabled,
        alpha: false,
        // One tone mapper for the frame. OutputPass and the sky dome both read
        // this value, so the switch lives here and nowhere else.
        toneMapping: postSettings.toneMapping === "agx" ? AgXToneMapping : ACESFilmicToneMapping,
      }}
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
      {bridgeheadStand ? (
        <BridgeheadPhysicsScene />
      ) : (
        <>
          <TownScene />
          <WeatherRig />
          <MarketStalls />
          <EventDecorations />
          <FestivalAtmosphere />
          <SceneEventLabels />
          <AudioCameraProbe />
          <SelectionAnchorProjector />
        </>
      )}
      {postSettings.enabled ? <BloomComposer settings={postSettings} /> : null}
      <SceneCompileGate />
      <QualityGovernor />
      <ShadowRangeDriver />
      <PerfProbe />
      <FirstFrameProbe />
    </Canvas>
  );
}