/** Shortest signed angle from a to b, in (-PI, PI]. */
export function angleDelta(a: number, b: number): number {
  let delta = (b - a) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

/**
 * Turn toward a heading at a bounded rate, so a 90 degree corner is a short arc
 * rather than a snap. The rate is radians per simulated second.
 */
export function turnToward(current: number, target: number, simSeconds: number, rate = 3.2): number {
  const delta = angleDelta(current, target);
  const maxStep = rate * simSeconds;
  if (Math.abs(delta) <= maxStep) return target;
  return current + Math.sign(delta) * maxStep;
}

export function clampHeading(angle: number): number {
  const twoPi = Math.PI * 2;
  return ((angle % twoPi) + twoPi) % twoPi;
}
