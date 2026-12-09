import { useEffect, useMemo } from "react";
import { OrbitControls } from "@react-three/drei";
import { useTownStore } from "../store/useTownStore";
import { Lighting } from "../scene/Lighting";
import { SkyDomeLive } from "../environment/sky/SkyDomeLive";
import { FogBanks } from "../environment/FogBanks";
import { GroundRenderer } from "../town/GroundRenderer";
import { HISTORICAL_ROAD_TONE, RoadRenderer } from "../town/RoadRenderer";
import { RiverRenderer } from "../town/RiverRenderer";
import { TraditionalBuildingRenderer } from "../traditional-buildings/TraditionalBuildingRenderer";
import { RainbowBridgeRenderer } from "../bridges/RainbowBridgeRenderer";
import { ShopfrontRenderer } from "../shopfronts/ShopfrontRenderer";
import { HistoricalPropRenderer } from "../historical-props/HistoricalPropRenderer";
import { BridgeheadStand } from "./BridgeheadStand";
import { NORTHERN_SONG_MATERIALS as M } from "../../data/styles/northern-song/material-config";
import { buildBridgeheadSlice } from "./bridgehead-slice";
import { buildStandProps } from "./stand-props";
import { readStandCamera } from "./stand-camera";

const SKY = "#cfd9d4";

/**
 * The bridgehead stand: the shipped 汴京 assets at 虹桥, inside the host canvas,
 * camera and render loop. Physics actors join this tree once the slice is framed.
 */
export function BridgeheadPhysicsScene() {
  const world = useTownStore((s) => s.world);
  const slice = useMemo(() => buildBridgeheadSlice(world), [world]);
  const camera = useMemo(() => readStandCamera(window.location.search), []);
  const standProps = useMemo(() => buildStandProps(), []);
  useEffect(() => () => standProps.dispose(), [standProps]);
  return (
    <>
      <color attach="background" args={[SKY]} />
      <fog attach="fog" args={[SKY, 190, 520]} />
      <Lighting shadows bounds={120} sunIntensity={1.95} skyColor="#dbe6dd" groundColor="#cfc3a8" fillIntensity={1.55} />
      <SkyDomeLive />
      <OrbitControls
        makeDefault
        target={camera.target}
        maxDistance={170}
        minDistance={6}
        maxPolarAngle={1.45}
      />
      <GroundRenderer world={slice} showGrid={false} color={M.groundEarth} />
      {slice.river ? <RiverRenderer river={slice.river} /> : null}
      <FogBanks world={slice} />
      <RoadRenderer world={slice} tone={HISTORICAL_ROAD_TONE} />
      <TraditionalBuildingRenderer buildings={slice.buildings} />
      <RainbowBridgeRenderer bridges={slice.bridges ?? []} />
      <ShopfrontRenderer shops={slice.shops ?? []} />
      <HistoricalPropRenderer props={slice.props} />
      <primitive object={standProps.group} />
      <BridgeheadStand />
    </>
  );
}