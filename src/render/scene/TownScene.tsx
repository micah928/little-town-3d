import { Lighting } from "./Lighting";
import { BianjingScene } from "./BianjingScene";
import { CameraController } from "../camera/CameraController";
import { GroundRenderer } from "../town/GroundRenderer";
import { RoadRenderer } from "../town/RoadRenderer";
import { BuildingRenderer } from "../town/BuildingRenderer";
import { ParkRenderer } from "../town/ParkRenderer";
import { TreeRenderer } from "../town/TreeRenderer";
import { StreetFurnitureRenderer } from "../town/StreetFurnitureRenderer";
import { BlockOverlay, ParcelOverlay, ZoneOverlay } from "../town/Overlays";
import { PedestrianRenderer } from "../people/PedestrianRenderer";
import { ResidentRouteRenderer } from "../people/ResidentRouteRenderer";
import { NavigationDebugRenderer } from "../people/NavigationDebugRenderer";
import { VehicleRenderer } from "../vehicles";
import { EconomyOverlay } from "../economy/EconomyOverlay";
import { PortCargoRenderer } from "../logistics/PortCargoRenderer";
import { TransportNetworkOverlay } from "../traffic-effects/TransportNetworkOverlay";
import { useSimulationStore } from "../store/useSimulationStore";
import { useTownStore } from "../store/useTownStore";

export function TownScene() {
  const world = useTownStore((s) => s.world);
  const layers = useTownStore((s) => s.layers);
  const navigation = useSimulationStore((s) => s.simulation?.navigation ?? null);

  if (world.stylePreset === "northern-song-bianjing") {
    return <BianjingScene world={world} />;
  }

  const trees = world.props.filter((p) => p.kind === "tree");
  const furniture = world.props.filter((p) => p.kind !== "tree");

  return (
    <>
      <color attach="background" args={["#bcd3e6"]} />
      <fog attach="fog" args={["#bcd3e6", 180, 420]} />
      <Lighting />
      <CameraController />

      <GroundRenderer world={world} showGrid={layers.grid} />

      {layers.roads && <RoadRenderer world={world} />}
      {layers.green && <ParkRenderer world={world} />}
      {layers.buildings && <BuildingRenderer buildings={world.buildings} />}
      {layers.green && <TreeRenderer trees={trees} />}
      {layers.green && <StreetFurnitureRenderer props={furniture} />}

      <PedestrianRenderer />
      <ResidentRouteRenderer />
      <NavigationDebugRenderer assets={navigation} />

      <VehicleRenderer />
      <PortCargoRenderer />
      <TransportNetworkOverlay />
      <EconomyOverlay />

      {layers.blocks && <BlockOverlay world={world} />}
      {layers.parcels && <ParcelOverlay world={world} />}
      {layers.zones && <ZoneOverlay world={world} />}
    </>
  );
}
