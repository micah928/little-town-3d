import { cargoWeight } from "./cargo-transfer";
import type { FreightCargo, TransportMode, TransportTask } from "./logistics-types";

let taskSequence = 0;

export function resetTransportTaskSequence(): void {
  taskSequence = 0;
}

export function nextTaskId(): string {
  taskSequence += 1;
  return "tt-" + String(taskSequence).padStart(4, "0");
}

let cargoSequence = 0;

export function resetCargoSequence(): void {
  cargoSequence = 0;
}

export function createCargo(input: {
  type: string;
  quantity: number;
  sourceLocationId: string;
  destinationLocationId: string;
}): FreightCargo {
  cargoSequence += 1;
  return {
    id: "cg-" + String(cargoSequence).padStart(4, "0"),
    type: input.type,
    quantity: input.quantity,
    weight: cargoWeight(input.quantity, input.type),
    sourceLocationId: input.sourceLocationId,
    destinationLocationId: input.destinationLocationId,
    status: "stored",
    lastLocationId: input.sourceLocationId,
  };
}

export function createTask(input: {
  cargo: FreightCargo;
  sourceLocationId: string;
  destinationLocationId: string;
  transportMode: TransportMode;
  minute: number;
}): TransportTask {
  return {
    id: nextTaskId(),
    cargoId: input.cargo.id,
    sourceLocationId: input.sourceLocationId,
    destinationLocationId: input.destinationLocationId,
    transportMode: input.transportMode,
    status: "queued",
    createdAt: input.minute,
  };
}
