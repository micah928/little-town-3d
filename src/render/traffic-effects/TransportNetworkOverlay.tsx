import { useEffect, useMemo, type ReactElement } from "react";
import { useSimulationStore } from "../store/useSimulationStore";
import { useTransportUiStore } from "../../ui/stores/transport-ui-store";
import { crossTicks, logisticsSpurs, pointGeometry, polylineSegments } from "./network-line-geometry";

const ROAD_COLOR = "#7a4b2a";
const ROAD_NODE_COLOR = "#3f7a4a";
const ZONE_COLOR = "#b0762a";
const SPUR_COLOR = "#8a6435";

/**
 * Street network debug lines: every transport edge, its nodes, the loading zones
 * and the logistics spurs. Each switch owns its own buffers, so turning a layer
 * off disposes exactly that layer and rebuilds it when switched back on.
 */
export function TransportNetworkOverlay(): ReactElement | null {
  const showRoadNetwork = useTransportUiStore((state) => state.showRoadNetwork);
  const showRoutes = useTransportUiStore((state) => state.showRoutes);
  const simulation = useSimulationStore((state) => state.simulation);

  const roads = useMemo(() => {
    if (!showRoadNetwork || !simulation) return null;
    const network = simulation.transport.transport.network;
    return {
      edges: polylineSegments(network.edges, 0.12),
      nodes: pointGeometry(network.nodes.map((node) => node.position), 0.16),
      zones: crossTicks(network.loadingZones.map((zone) => zone.position), 0.18, 0.55),
    };
  }, [showRoadNetwork, simulation]);

  const spurs = useMemo(() => {
    if (!showRoutes || !simulation) return null;
    const runtime = simulation.transport;
    return logisticsSpurs(runtime.transport.network, runtime.ports.facilities, runtime.waterway.network.slots);
  }, [showRoutes, simulation]);

  useEffect(() => {
    if (!roads) return;
    return () => {
      roads.edges.geometry.dispose();
      roads.nodes.geometry.dispose();
      roads.zones.geometry.dispose();
    };
  }, [roads]);

  useEffect(() => {
    if (!spurs) return;
    return () => {
      spurs.geometry.dispose();
    };
  }, [spurs]);

  if (!roads && !spurs) return null;

  return (
    <group name="transport-network-overlay">
      {roads && roads.edges.count > 0 && (
        <lineSegments geometry={roads.edges.geometry}>
          <lineBasicMaterial color={ROAD_COLOR} transparent opacity={0.85} />
        </lineSegments>
      )}
      {roads && roads.nodes.count > 0 && (
        <points geometry={roads.nodes.geometry}>
          <pointsMaterial color={ROAD_NODE_COLOR} size={0.75} sizeAttenuation />
        </points>
      )}
      {roads && roads.zones.count > 0 && (
        <lineSegments geometry={roads.zones.geometry}>
          <lineBasicMaterial color={ZONE_COLOR} transparent opacity={0.9} />
        </lineSegments>
      )}
      {spurs && spurs.count > 0 && (
        <lineSegments geometry={spurs.geometry}>
          <lineBasicMaterial color={SPUR_COLOR} transparent opacity={0.55} />
        </lineSegments>
      )}
    </group>
  );
}
