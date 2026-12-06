import { useEffect, useMemo, type ReactElement } from "react";
import * as THREE from "three";
import { useSimulationStore } from "../store/useSimulationStore";
import { useTransportUiStore } from "../../ui/stores/transport-ui-store";

const CLEARANCE_COLOR = "#c97845";
const APPROACH_COLOR = "#8f5a3a";

/**
 * Bridge navigable envelope: the opening finally comes from the same clearance
 * config the boats use, so the drawn box can never drift from navigation.
 */
export function BridgeClearanceOverlay(): ReactElement | null {
  const show = useTransportUiStore((state) => state.showBridgeClearance);
  const simulation = useSimulationStore((state) => state.simulation);

  const layers = useMemo(() => {
    if (!show || !simulation) return null;
    const envelope: number[] = [];
    const approach: number[] = [];
    let envelopeCount = 0;
    let approachCount = 0;
    for (const pass of simulation.transport.boats.bridges) {
      const { bridge, clearance } = pass;
      const cx = bridge.center.x;
      const cz = bridge.center.z;
      const dx = bridge.end.x - bridge.start.x;
      const dz = bridge.end.z - bridge.start.z;
      const length = Math.hypot(dx, dz) || 1;
      const ax = dx / length;
      const az = dz / length;
      const tx = -az;
      const tz = ax;
      const half = clearance.openingWidth / 2;
      const reach = clearance.approachDistance;
      const y0 = clearance.waterLevel + 0.08;
      const y1 = clearance.deckUndersideY;
      const corners = [
        [cx + ax * half + tx * reach, cz + az * half + tz * reach],
        [cx + ax * half - tx * reach, cz + az * half - tz * reach],
        [cx - ax * half + tx * reach, cz - az * half + tz * reach],
        [cx - ax * half - tx * reach, cz - az * half - tz * reach],
      ];
      const add = (target: number[], a: number[], b: number[]): void => {
        target.push(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!);
      };
      for (const [index, corner] of corners.entries()) {
        add(envelope, [corner[0]!, y0, corner[1]!], [corner[0]!, y1, corner[1]!]);
        const next = corners[(index + 1) % corners.length]!;
        add(envelope, [corner[0]!, y1, corner[1]!], [next[0]!, y1, next[1]!]);
        add(envelope, [corner[0]!, y0, corner[1]!], [next[0]!, y0, next[1]!]);
      }
      envelopeCount += 12;
      for (const sign of [-1, 1]) {
        const x = cx + ax * half * sign;
        const z = cz + az * half * sign;
        add(approach, [x + tx * reach, y0, z + tz * reach], [x + tx * reach, y1, z + tz * reach]);
        add(approach, [x + tx * reach, y0, z + tz * reach], [x - tx * reach, y0, z - tz * reach]);
        approachCount += 2;
      }
    }
    const make = (values: number[], count: number) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(values, 3));
      return { geometry, count };
    };
    return { envelope: make(envelope, envelopeCount), approach: make(approach, approachCount) };
  }, [show, simulation]);

  useEffect(() => {
    if (!layers) return;
    return () => {
      layers.envelope.geometry.dispose();
      layers.approach.geometry.dispose();
    };
  }, [layers]);

  if (!layers) return null;
  return (
    <group name="bridge-clearance">
      <lineSegments geometry={layers.envelope.geometry}>
        <lineBasicMaterial color={CLEARANCE_COLOR} transparent opacity={0.8} />
      </lineSegments>
      <lineSegments geometry={layers.approach.geometry}>
        <lineBasicMaterial color={APPROACH_COLOR} transparent opacity={0.55} />
      </lineSegments>
    </group>
  );
}
