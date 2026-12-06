import { useEffect, useMemo } from "react";
import type { ReactElement } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { useFrame } from "@react-three/fiber";
import type { VehicleTransform } from "../../simulation/vehicles/vehicle-types";
import { useTransportUiStore } from "../../ui/stores/transport-ui-store";
import { selectVehicleInScene } from "../../ui/shell/scene-selection";
import { useSimulationStore } from "../store/useSimulationStore";
import { VehicleBatches } from "./vehicle-batches";

const NO_TRANSFORMS: readonly VehicleTransform[] = [];
const MIN_CAPACITY = 24;
const CAPACITY_MARGIN = 4;

export function VehicleRenderer(): ReactElement {
  const batches = useMemo(() => {
    const live = useSimulationStore.getState().simulation?.engine.vehicleTransforms().length ?? 0;
    return new VehicleBatches(Math.max(MIN_CAPACITY, live + CAPACITY_MARGIN));
  }, []);
  const selectedVehicleId = useTransportUiStore((state) => state.selectedVehicleId);

  useEffect(() => {
    batches.retain();
    return () => batches.release();
  }, [batches]);

  useEffect(() => {
    batches.setSelected(selectedVehicleId);
  }, [batches, selectedVehicleId]);

  const handlers = useMemo(
    () =>
      batches.parts.map(
        (_part, partIndex) => (event: ThreeEvent<MouseEvent>) => {
          event.stopPropagation();
          if (event.instanceId === undefined) return;
          const vehicleId = batches.vehicleIdAt(partIndex, event.instanceId);
          if (vehicleId !== null) selectVehicleInScene(vehicleId);
        }
      ),
    [batches]
  );

  useFrame((state, delta) => {
    const transforms =
      useSimulationStore.getState().simulation?.engine.vehicleTransforms() ?? NO_TRANSFORMS;
    batches.update(transforms, state.camera.position, delta);
  });

  return (
    <group name="vehicles">
      {batches.parts.map((part, index) => (
        <primitive key={part.id} object={part.mesh} onClick={handlers[index]} />
      ))}
    </group>
  );
}