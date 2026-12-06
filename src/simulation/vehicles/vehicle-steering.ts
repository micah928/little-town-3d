/** Turns a heading toward a target with a per-second yaw limit. */
export const MAX_YAW_RATE = 1.1;

export function angleDelta(from: number, to: number): number {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

export function turnHeading(current: number, target: number, seconds: number, rate = MAX_YAW_RATE): number {
  const delta = angleDelta(current, target);
  const limit = rate * Math.max(0, seconds);
  if (Math.abs(delta) <= limit) return normalizeAngle(target);
  return normalizeAngle(current + Math.sign(delta) * limit);
}

export function normalizeAngle(angle: number): number {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

/** Wheel roll is a pure visual readout of distance travelled. */
export function advanceWheelAngle(current: number, metres: number, radius: number): number {
  if (radius <= 0) return current;
  return current + metres / radius;
}
