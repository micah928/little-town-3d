import { BRIDGEHEAD_CAMERA } from "./bridgehead-slice";

export interface StandCamera {
  position: [number, number, number];
  target: [number, number, number];
}

export function readStandCamera(search: string): StandCamera {
  const raw = new URLSearchParams(search).get("cam");
  if (!raw) return { position: BRIDGEHEAD_CAMERA.position, target: BRIDGEHEAD_CAMERA.target };
  const parts = raw.split(",").map(Number);
  if (parts.length !== 6 || parts.some((n) => !Number.isFinite(n))) {
    return { position: BRIDGEHEAD_CAMERA.position, target: BRIDGEHEAD_CAMERA.target };
  }
  return { position: [parts[0], parts[1], parts[2]], target: [parts[3], parts[4], parts[5]] };
}