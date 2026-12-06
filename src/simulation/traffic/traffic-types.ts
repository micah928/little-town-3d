export interface TrafficStats {
  narrowEdges: number;
  narrowClaims: number;
  narrowWaits: number;
  intersectionReservations: number;
  pedestrianYields: number;
  bridgeWaiting: number;
  blockedVehicles: number;
}

export function emptyTrafficStats(): TrafficStats {
  return {
    narrowEdges: 0,
    narrowClaims: 0,
    narrowWaits: 0,
    intersectionReservations: 0,
    pedestrianYields: 0,
    bridgeWaiting: 0,
    blockedVehicles: 0,
  };
}
