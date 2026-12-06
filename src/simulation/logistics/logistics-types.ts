/** Cargo state machine: stored → loading → in_transit → unloading → delivered. */
export type CargoStatus = "stored" | "loading" | "in_transit" | "unloading" | "delivered";

export type TransportMode = "cart" | "porter" | "ship" | "combined";

export type TransportTaskStatus =
  | "created"
  | "queued"
  | "assigned"
  | "loading"
  | "in_transit"
  | "unloading"
  | "delivered"
  | "failed"
  | "cancelled";

export interface FreightCargo {
  id: string;
  /** Freight catalogue id (grain, cloth, tea …). */
  type: string;
  quantity: number;
  weight: number;
  sourceLocationId: string;
  destinationLocationId: string;
  status: CargoStatus;
  lastLocationId: string;
  carriedBy?: string;
}

export interface TransportTask {
  id: string;
  cargoId: string;
  sourceLocationId: string;
  destinationLocationId: string;
  transportMode: TransportMode;
  assignedEntityId?: string;
  status: TransportTaskStatus;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
}

export interface LogisticsStats {
  cargoTotal: number;
  cargoStored: number;
  cargoInTransit: number;
  cargoDelivered: number;
  tasksTotal: number;
  tasksQueued: number;
  tasksActive: number;
  tasksDelivered: number;
  tasksFailed: number;
  shipTasks: number;
  cartTasks: number;
  transferredUnits: number;
  averageDeliveryMinutes: number;
}

export function emptyLogisticsStats(): LogisticsStats {
  return {
    cargoTotal: 0,
    cargoStored: 0,
    cargoInTransit: 0,
    cargoDelivered: 0,
    tasksTotal: 0,
    tasksQueued: 0,
    tasksActive: 0,
    tasksDelivered: 0,
    tasksFailed: 0,
    shipTasks: 0,
    cartTasks: 0,
    transferredUnits: 0,
    averageDeliveryMinutes: 0,
  };
}
