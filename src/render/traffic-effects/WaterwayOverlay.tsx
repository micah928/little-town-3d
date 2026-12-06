import { useEffect, useMemo, type ReactElement } from "react";
import { useSimulationStore } from "../store/useSimulationStore";
import { useTransportUiStore } from "../../ui/stores/transport-ui-store";
import { flowArrows, pointGeometry, polylineSegments, waterwayBanks } from "./network-line-geometry";

const CENTERLINE_COLOR = "#2f6b7a";
const BANK_COLOR = "#4b8b95";
const NODE_COLOR = "#2f8a6a";
const FLOW_COLOR = "#3f98a4";

/**
 * Navigable channel: centreline of every waterway edge, its two banks, and the
 * channel nodes. Geometry is built once per network and only while the waterway
 * layer is on.
 */
export function WaterwayOverlay(): ReactElement | null {
  const showWaterway = useTransportUiStore((state) => state.showWaterway);
  const simulation = useSimulationStore((state) => state.simulation);

  const layers = useMemo(() => {
    if (!showWaterway || !simulation) return null;
    const network = simulation.transport.waterway.network;
    return {
      centerline: polylineSegments(network.edges, 0.09),
      banks: waterwayBanks(network),
      nodes: pointGeometry(network.nodes.map((node) => node.position), 0.12),
      flow: flowArrows(network),
    };
  }, [showWaterway, simulation]);

  useEffect(() => {
    if (!layers) return;
    return () => {
      layers.centerline.geometry.dispose();
      layers.banks.geometry.dispose();
      layers.nodes.geometry.dispose();
      layers.flow.geometry.dispose();
    };
  }, [layers]);

  if (!layers) return null;

  return (
    <group name="waterway-overlay">
      {layers.centerline.count > 0 && (
        <lineSegments geometry={layers.centerline.geometry}>
          <lineBasicMaterial color={CENTERLINE_COLOR} transparent opacity={0.95} />
        </lineSegments>
      )}
      {layers.banks.count > 0 && (
        <lineSegments geometry={layers.banks.geometry}>
          <lineBasicMaterial color={BANK_COLOR} transparent opacity={0.45} />
        </lineSegments>
      )}
      {layers.flow.count > 0 && (
        <lineSegments geometry={layers.flow.geometry}>
          <lineBasicMaterial color={FLOW_COLOR} transparent opacity={0.8} />
        </lineSegments>
      )}
      {layers.nodes.count > 0 && (
        <points geometry={layers.nodes.geometry}>
          <pointsMaterial color={NODE_COLOR} size={0.9} sizeAttenuation />
        </points>
      )}
    </group>
  );
}
