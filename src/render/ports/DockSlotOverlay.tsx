import { useEffect, useMemo, type ReactElement } from "react";
import * as THREE from "three";
import { useSimulationStore } from "../store/useSimulationStore";
import { useTransportUiStore } from "../../ui/stores/transport-ui-store";
import { buildDockSlotMarkers } from "./dock-slot-geometry";

const SLOT_LINE_COLOR = "#2f6b7a";
const SLOT_FILL_COLOR = "#3f8ea0";

/**
 * Berth rectangles for the river: line outline plus a translucent patch. The
 * geometry exists only while the dock-slot layer is on; switching it off
 * returns null and the effect cleanup disposes the buffers.
 */
export function DockSlotOverlay(): ReactElement | null {
  const showDockSlots = useTransportUiStore((state) => state.showDockSlots);
  const simulation = useSimulationStore((state) => state.simulation);

  const marks = useMemo(() => {
    if (!showDockSlots || !simulation) return null;
    return buildDockSlotMarkers(simulation.transport.waterway.network.slots);
  }, [showDockSlots, simulation]);

  useEffect(() => {
    if (!marks) return;
    return () => {
      marks.outline.dispose();
      marks.patch.dispose();
    };
  }, [marks]);

  if (!showDockSlots || !marks || marks.count === 0) return null;

  return (
    <group name="dock-slots">
      <lineSegments geometry={marks.outline}>
        <lineBasicMaterial color={SLOT_LINE_COLOR} transparent opacity={0.9} />
      </lineSegments>
      <mesh geometry={marks.patch}>
        <meshBasicMaterial
          color={SLOT_FILL_COLOR}
          transparent
          opacity={0.22}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}
