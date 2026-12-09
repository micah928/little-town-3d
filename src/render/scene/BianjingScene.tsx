import { useCallback, useMemo } from "react";
import type { TownWorld } from "../../world/types";
import { NORTHERN_SONG_MATERIALS as M } from "../../data/styles/northern-song/material-config";
import { Lighting } from "./Lighting";
import { SkyDomeLive } from "../environment/sky/SkyDomeLive";
import { FogBanks } from "../environment/FogBanks";
import { CameraController } from "../camera/CameraController";
import { GroundRenderer } from "../town/GroundRenderer";
import { RoadRenderer, HISTORICAL_ROAD_TONE } from "../town/RoadRenderer";
import { ParkRenderer } from "../town/ParkRenderer";
import { RiverRenderer } from "../town/RiverRenderer";
import { GPGPURiver } from "../particles/GPGPURiver";
import { TraditionalBuildingRenderer } from "../traditional-buildings/TraditionalBuildingRenderer";
import { RainbowBridgeRenderer } from "../bridges/RainbowBridgeRenderer";
import { ShopfrontRenderer } from "../shopfronts/ShopfrontRenderer";
import { HistoricalPropRenderer } from "../historical-props/HistoricalPropRenderer";
import { NightRiverSample } from "../night/NightRiverSample";
import { SpatialAudio } from "../../audio/SpatialAudio";
import { useAudioLifecycleMounted } from "../../audio/audio-lifecycle-probe";
import { LifeDebugProbe } from "../life/LifeDebugProbe";
import { VenueDressing } from "../venues/VenueDressing";
import { BlockOverlay, ParcelOverlay, ZoneOverlay } from "../town/Overlays";
import { PedestrianRenderer } from "../people/PedestrianRenderer";
import { ResidentRouteRenderer } from "../people/ResidentRouteRenderer";
import { NavigationDebugRenderer } from "../people/NavigationDebugRenderer";
import { VehicleRenderer } from "../vehicles";
import { BoatRenderer } from "../boats";
import { DragonBoats } from "../boats/DragonBoats";
import { EconomyOverlay } from "../economy/EconomyOverlay";
import { PortCargoRenderer } from "../logistics/PortCargoRenderer";
import { TransportNetworkOverlay } from "../traffic-effects/TransportNetworkOverlay";
import { WaterwayOverlay } from "../traffic-effects/WaterwayOverlay";
import { DockSlotOverlay } from "../ports/DockSlotOverlay";
import { BridgeClearanceOverlay } from "../ports/BridgeClearanceOverlay";
import { CompoundOverlay } from "../compound/CompoundOverlay";
import { useSimulationStore } from "../store/useSimulationStore";
import { useTownStore } from "../store/useTownStore";
import { NORTHERN_SONG_STREETS, type StreetClass } from "../../data/styles/northern-song/street-config";

import { defaultFoam } from "../quality";

const SKY = "#cfd9d4";

/**
 * Foam is 65k points plus a compute pass. `?foam=0` forces it off, `?foam=1`
 * forces it on, and with no flag the quality profile decides (low drops it).
 */
const FOAM_PARAM =
  typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("foam");
const FOAM_ENABLED = FOAM_PARAM === null ? defaultFoam() : FOAM_PARAM !== "0";

/** `?shadow=0` drops the sun depth pass, the single most expensive pass here. */
const SHADOWS_ENABLED =
  typeof window === "undefined" || new URLSearchParams(window.location.search).get("shadow") !== "0";

/**
 * Northern-Song Bianjing: river first, then streets, bridges, timber buildings
 * and finally everything people left on the ground.
 */
export function BianjingScene({ world }: { world: TownWorld }) {
  const layers = useTownStore((s) => s.layers);
  const audioMounted = useAudioLifecycleMounted();
  const navigation = useSimulationStore((s) => s.simulation?.navigation ?? null);
  const noteDoorClosed = useCallback((buildingId: string) => {
    const simulation = useSimulationStore.getState().simulation;
    if (!simulation) return;
    simulation.pedestrians.noteDoorClosed(buildingId, simulation.engine.time.totalMinutes);
  }, []);
  // Only the two paved Song streets keep a stone kerb; lanes stay bare earth.
  const kerbWidth = useMemo(
    () => (edge: { streetClass?: string }) => {
      const cls = edge.streetClass as StreetClass | undefined;
      return cls === "market-main" || cls === "bridge-approach" ? NORTHERN_SONG_STREETS[cls].sidewalk : 0;
    },
    []
  );

  return (
    <>
      <color attach="background" args={[SKY]} />
      <fog attach="fog" args={[SKY, 190, 520]} />
      <Lighting
        shadows={SHADOWS_ENABLED}
        bounds={170}
        sunIntensity={1.95}
        skyColor="#dbe6dd"
        groundColor="#cfc3a8"
        fillIntensity={1.55}
      />
      <SkyDomeLive />
      <CameraController />

      <GroundRenderer world={world} showGrid={layers.grid} color={M.groundEarth} />

      {layers.river && world.river && <RiverRenderer river={world.river} />}
      {layers.river && world.river && FOAM_ENABLED ? <GPGPURiver river={world.river} /> : null}
      <FogBanks world={world} />
      {layers.roads && <RoadRenderer world={world} tone={HISTORICAL_ROAD_TONE} kerbWidth={kerbWidth} />}
      {layers.green && <ParkRenderer world={world} color="#7f8f63" />}
      {layers.buildings && <TraditionalBuildingRenderer buildings={world.buildings} onDoorClose={noteDoorClosed} />}
      {layers.bridges && <RainbowBridgeRenderer bridges={world.bridges ?? []} />}
      {layers.shops && <ShopfrontRenderer shops={world.shops ?? []} />}
      <HistoricalPropRenderer props={world.props} />
      <NightRiverSample world={world} />
      {audioMounted ? <SpatialAudio /> : null}
      <LifeDebugProbe />
      <VenueDressing world={world} />

      <PedestrianRenderer />
      <ResidentRouteRenderer />
      <NavigationDebugRenderer assets={navigation} />

      <VehicleRenderer />
      <BoatRenderer />
      <DragonBoats />
      <PortCargoRenderer />
      <TransportNetworkOverlay />
      <EconomyOverlay />
      <WaterwayOverlay />
      <DockSlotOverlay />
      <BridgeClearanceOverlay />

      <CompoundOverlay />

      {layers.blocks && <BlockOverlay world={world} />}
      {layers.parcels && <ParcelOverlay world={world} />}
      {layers.zones && <ZoneOverlay world={world} />}
    </>
  );
}
