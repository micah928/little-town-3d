/** Mutable listener sample shared by the R3F probe and the audio director. */
let x = 0;
let z = 0;

export function setAudioListener(nextX: number, nextZ: number): void {
  x = nextX;
  z = nextZ;
}

export function getAudioListener(): { x: number; z: number } {
  return { x, z };
}